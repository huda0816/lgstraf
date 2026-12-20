import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    Check,
    ChevronDown,
    ClipboardPenLine,
    Layers2,
    Link2,
    LoaderCircle,
    RotateCcw,
    Shuffle,
    Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ToggleButton } from "@/components/ui/toggle-button";
import { GeminiSettings } from "@/components/GeminiSettings";
import { getGeminiFeedback, type GeminiFeedback } from "@/lib/gemini";
import { loadSheet, parseSheetUrl, type Question } from "@/lib/sheets";

type Mode = "written" | "flip";
type Options = {
    url: string;
    categories: string[] | null;
    count: string;
    order: "random" | "ordered";
    mode: Mode;
    source?: "chapters" | "starred";
};
type AnswerState = {
    input: string;
    revealed: boolean;
    flipped: boolean;
    feedback?: string | GeminiFeedback;
};
type FeedbackStatus = { loading: boolean; error?: string }
type Session = {
    version: 1;
    options: Options;
    questions: Question[];
    current: number;
    answers: AnswerState[];
};
type SavedSheet = { id: string; label: string; url: string }
type SheetCache = { hash: string; questions: Question[]; checkedAt: number };
type PendingSheetUpdate = { hash: string; questions: Question[]; options: Options; changedStarCount: number };
const SESSION_KEY = "lernraum.session.v2";
const URL_KEY = "lernraum.url";
const SHEETS_KEY = "lernraum.sheets.v2";
const LAST_SELECTED_SHEET_KEY = "lernraum.last-selected-sheet.v1";
const SHEET_CACHE_KEY = "lernraum.sheet-cache.v2";
const STARRED_KEY = "lernraum.starred.v2";
const GEMINI_KEY = "lernraum.gemini.key";
const blankOptions: Options = {
    url: "",
    categories: [],
    count: "all",
    order: "random",
    mode: "written",
    source: "chapters",
};

const cardClass = "rounded-2xl border border-card-border bg-white px-8.5 py-7.5 shadow-card max-tablet:px-5 max-tablet:py-6";
const settingLabelClass = "mb-2.25 block type-label font-bold text-label-ink";
const errorClass = "mt-2.25 flex items-center gap-1.5 type-caption leading-feedback text-error-ink";
const questionTextClass = "mb-6.75 mt-5.5 block whitespace-pre-wrap wrap-anywhere font-display type-question font-normal leading-question tracking-question text-question-ink max-tablet:type-question-mobile";
const solutionLabelClass = "flex items-center justify-between gap-2.5 type-overline font-bold tracking-solution";
const dialogIconClass = "grid h-11.25 w-11.25 place-items-center rounded-xl bg-dialog-icon-bg text-dialog-icon-ink";
const dialogActionsClass = "mt-6.25 flex justify-end gap-2.25";

function readStorage(key: string) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}
function writeStorage(key: string, value: string) {
    try {
        localStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}
function readSheetCache(key: string): SheetCache | null {
    try {
        const all = JSON.parse(readStorage(SHEET_CACHE_KEY) || "{}");
        const cache = all?.[key];
        if (cache && typeof cache.hash === "string" && Array.isArray(cache.questions)) return cache as SheetCache;
    } catch { /* Invalid cache is ignored and fetched again. */ }
    return null;
}
function saveSheetCache(key: string, cache: SheetCache) {
    try {
        const all = JSON.parse(readStorage(SHEET_CACHE_KEY) || "{}");
        all[key] = cache;
        return writeStorage(SHEET_CACHE_KEY, JSON.stringify(all));
    } catch { return false; }
}
async function hashQuestions(questions: Question[]) {
    const bytes = new TextEncoder().encode(JSON.stringify(questions));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
function getSavedSheets(): SavedSheet[] {
    try {
        const data: unknown = JSON.parse(readStorage(SHEETS_KEY) || "null");
        if (Array.isArray(data))
            return data.filter(
                (item): item is SavedSheet =>
                    Boolean(item) &&
                    typeof item === "object" &&
                    typeof item.id === "string" &&
                    typeof item.label === "string" &&
                    typeof item.url === "string",
            );
        const legacyUrl = readStorage(URL_KEY);
        if (legacyUrl) {
            const parsed = parseSheetUrl(legacyUrl);
            return [
                {
                    id: JSON.stringify([parsed.id, parsed.gid]),
                    label: "Mein Sheet",
                    url: legacyUrl,
                },
            ];
        }
    } catch {
        /* Invalid legacy data is ignored. */
    }
    return [];
}
function getLastSelectedSheet(): SavedSheet | null {
    const sheets = getSavedSheets();
    const lastId = readStorage(LAST_SELECTED_SHEET_KEY);
    return sheets.find((sheet) => sheet.id === lastId) ?? sheets[0] ?? null;
}
function readStarred(): Record<string, string[]> {
    try {
        const data: unknown = JSON.parse(readStorage(STARRED_KEY) || "{}");
        if (!data || typeof data !== "object" || Array.isArray(data)) return {};
        return Object.fromEntries(
            Object.entries(data).filter(
                (entry): entry is [string, string[]] =>
                    Array.isArray(entry[1]) &&
                    entry[1].every((value) => typeof value === "string"),
            ),
        );
    } catch {
        return {};
    }
}
function sheetKey(url: string) {
    try {
        const { id, gid } = parseSheetUrl(url);
        return JSON.stringify([id, gid]);
    } catch {
        return null;
    }
}
function questionKey(question: Question) {
    return JSON.stringify([question.question, question.category]);
}
function getSession(): Session | null {
    try {
        const data = JSON.parse(
            readStorage(SESSION_KEY) || "null",
        ) as Session | null;
        if (
            !data ||
            data.version !== 1 ||
            !Array.isArray(data.questions) ||
            !data.questions.length ||
            !Array.isArray(data.answers) ||
            data.answers.length !== data.questions.length ||
            !data.options ||
            !Number.isInteger(data.current) ||
            data.current < 0 ||
            data.current >= data.questions.length
        )
            return null;
        return data;
    } catch {
        return null;
    }
}
function shuffled<T>(items: T[]) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

export default function App() {
    const [saved] = useState(getSession);
    const [savedSheets, setSavedSheets] = useState(getSavedSheets);
    const [initialSheet] = useState(getLastSelectedSheet);
    const [selectedSheetId, setSelectedSheetId] = useState(
        () => initialSheet?.id || "",
    );
    const [addingSheet, setAddingSheet] = useState(
        () => getSavedSheets().length === 0,
    );
    const [sheetLabel, setSheetLabel] = useState(
        "",
    );
    const [sheetUrl, setSheetUrl] = useState("");
    const [sheetError, setSheetError] = useState("");
    const [resumeOpen, setResumeOpen] = useState(Boolean(saved));
    const [options, setOptions] = useState<Options>(() => ({
        ...blankOptions,
        url: initialSheet?.url || "",
    }));
    const [session, setSession] = useState<Session | null>(null);
    const [questions, setQuestions] = useState<Question[]>([]);
    const [starred, setStarred] = useState(readStarred);
    const [loading, setLoading] = useState(false);
    const [syncingSheet, setSyncingSheet] = useState(false);
    const [syncError, setSyncError] = useState("");
    const [pendingSheetUpdate, setPendingSheetUpdate] = useState<PendingSheetUpdate | null>(null);
    const [error, setError] = useState("");
    const [storageError, setStorageError] = useState(false);
    const [categoryOpen, setCategoryOpen] = useState(false);
    const [geminiEnabled, setGeminiEnabled] = useState(false);
    const [geminiKey, setGeminiKey] = useState(
        () => readStorage(GEMINI_KEY) || "",
    );
    const [geminiStorageError, setGeminiStorageError] = useState("");
    const [feedbackStatus, setFeedbackStatus] = useState<
        Record<number, FeedbackStatus>
    >({});
    const feedbackRequests = useRef(new Map<number, AbortController>());
    const requestId = useRef(0);
    const legalDetails = useRef<HTMLDetailsElement>(null);
    const questionCard = useRef<HTMLElement>(null);
    const scrollToQuestion = useRef(false);

    useLayoutEffect(() => {
        if (scrollToQuestion.current && session) {
            scrollToQuestion.current = false;
            const card = questionCard.current;
            if (card && card.getBoundingClientRect().top < 0)
                card.scrollIntoView({ block: "start" });
        }
    }, [session?.current]);

    useEffect(() => {
        const requests = feedbackRequests.current;
        return () => {
            requests.forEach((controller) => controller.abort());
            requests.clear();
        };
    }, []);

    useEffect(() => {
        if (session || resumeOpen || addingSheet || !options.url.trim()) {
            setLoading(false);
            setSyncingSheet(false);
            return;
        }
        const key = sheetKey(options.url);
        const cached = key ? readSheetCache(key) : null;
        if (cached) {
            setQuestions(cached.questions);
        } else {
            setQuestions([]);
        }
        const request = ++requestId.current;
        setError("");
        setSyncError("");
        setSyncingSheet(true);
        setLoading(!cached);
        const timer = window.setTimeout(() => {
            loadSheet(options.url)
                .then(async (data) => {
                    if (request !== requestId.current) return;
                    const hash = await hashQuestions(data);
                    if (request !== requestId.current) return;
                    if (key && cached && cached.hash !== hash) {
                        const oldStarKeys = starred[key] ?? [];
                        const freshQuestionKeys = new Set(data.map(questionKey));
                        const changedStarCount = oldStarKeys.filter(starKey => !freshQuestionKeys.has(starKey)).length;
                        setPendingSheetUpdate({ hash, questions: data, options, changedStarCount });
                    } else {
                        if (key && !saveSheetCache(key, { hash, questions: data, checkedAt: Date.now() })) setStorageError(true);
                        setQuestions(data);
                    }
                    setLoading(false);
                    setSyncingSheet(false);
                })
                .catch((err: unknown) => {
                    if (request === requestId.current) {
                        const message = err instanceof Error ? err.message : "Die Tabelle konnte nicht synchronisiert werden.";
                        if (!cached) setError(message);
                        else setSyncError(message);
                        setLoading(false);
                        setSyncingSheet(false);
                    }
                });
        }, cached ? 0 : 600);
        return () => {
            window.clearTimeout(timer);
            requestId.current++;
        };
    }, [options.url, session, resumeOpen, addingSheet]);

    useEffect(() => {
        if (session && !writeStorage(SESSION_KEY, JSON.stringify(session)))
            setStorageError(true);
    }, [session]);

    const categories = useMemo(
        () =>
            [...new Set(questions.map((q) => q.category).filter(Boolean))].sort((a, b) =>
                a.localeCompare(b, "de"),
            ),
        [questions],
    );
    const filtered = useMemo(
        () =>
            questions.filter(
                (q) =>
                    options.categories !== null &&
                    (options.categories.length === 0 ||
                        options.categories.includes(q.category)),
            ),
        [questions, options.categories],
    );
    const currentSheetKey = sheetKey(session?.options.url ?? options.url);
    const starredKeys = currentSheetKey ? (starred[currentSheetKey] ?? []) : [];
    const starredQuestions = questions.filter((question) =>
        starredKeys.includes(questionKey(question)),
    );
    const useStarred = options.source === "starred";
    const availableQuestions = useStarred ? starredQuestions : filtered;
    const updateOptions = (patch: Partial<Options>) =>
        setOptions((current) => ({ ...current, ...patch }));
    function selectSheet(id: string) {
        const selected = savedSheets.find((sheet) => sheet.id === id);
        if (!selected) return;
        setSelectedSheetId(id);
        if (!writeStorage(LAST_SELECTED_SHEET_KEY, id)) setStorageError(true);
        setAddingSheet(false);
        updateOptions({ url: selected.url, categories: [], count: "all" });
        setQuestions([]);
        setError("");
    }
    function saveSheet() {
        if (!sheetLabel.trim()) {
            setSheetError("Bitte gib dem Sheet ein Label.");
            return;
        }
        try {
            const parsed = parseSheetUrl(sheetUrl);
            const id = JSON.stringify([parsed.id, parsed.gid]);
            const sheet = { id, label: sheetLabel.trim(), url: sheetUrl.trim() };
            const next = [...savedSheets.filter((item) => item.id !== id), sheet];
            if (!writeStorage(SHEETS_KEY, JSON.stringify(next))) {
                setStorageError(true);
                return;
            }
            setSavedSheets(next);
            setSelectedSheetId(id);
            if (!writeStorage(LAST_SELECTED_SHEET_KEY, id)) setStorageError(true);
            if (sheet.url !== options.url) {
                setQuestions([]);
                setError("");
                updateOptions({ url: sheet.url, categories: [], count: "all" });
            }
            setAddingSheet(false);
            setSheetError("");
        } catch (err) {
            setSheetError(
                err instanceof Error
                    ? err.message
                    : "Bitte gib einen gültigen Google-Sheets-Link ein.",
            );
        }
    }
    function changeCategories(nextCategories: string[] | null) {
        const available = questions.filter(
            (question) =>
                nextCategories !== null &&
                (nextCategories.length === 0 ||
                    nextCategories.includes(question.category)),
        ).length;
        setOptions((current) => ({
            ...current,
            categories: nextCategories,
            count:
                current.count === "all"
                    ? "all"
                    : Number(current.count) > available ||
                        (current.categories === null && current.count === "0")
                        ? String(available)
                        : current.count,
        }));
    }
    function startWithQuestions(questionSet: Question[], startOptions: Options) {
        const key = sheetKey(startOptions.url);
        const startStarred = startOptions.source === "starred";
        const startCategories = questionSet.filter(
            (question) => startOptions.categories !== null &&
                (startOptions.categories.length === 0 || startOptions.categories.includes(question.category)),
        );
        const startAvailable = startStarred
            ? questionSet.filter((question) => key && (starred[key] ?? []).includes(questionKey(question)))
            : startCategories;
        if (!startAvailable.length) return false;
        const ordered = startOptions.order === "random" ? shuffled(startAvailable) : [...startAvailable];
        const count =
            startStarred || startOptions.count === "all"
                ? ordered.length
                : Number(startOptions.count);
        if (!Number.isInteger(count) || count < 1 || count > ordered.length) return false;
        const chosen = ordered.slice(0, count);
        setSession({
            version: 1,
            options: startOptions,
            questions: chosen,
            current: 0,
            answers: chosen.map(() => ({
                input: "",
                revealed: false,
                flipped: false,
            })),
        });
        writeStorage(URL_KEY, startOptions.url);
        return true;
    }
    function start() {
        if (!availableQuestions.length || syncingSheet || pendingSheetUpdate) return;
        startWithQuestions(questions, options);
    }
    function useUpdatedQuestions() {
        if (!pendingSheetUpdate) return;
        const key = sheetKey(pendingSheetUpdate.options.url);
        if (key && !saveSheetCache(key, { hash: pendingSheetUpdate.hash, questions: pendingSheetUpdate.questions, checkedAt: Date.now() })) setStorageError(true);
        if (key && pendingSheetUpdate.changedStarCount) {
            const freshKeys = new Set(pendingSheetUpdate.questions.map(questionKey));
            const nextStarred = { ...starred, [key]: (starred[key] ?? []).filter(starKey => freshKeys.has(starKey)) };
            setStarred(nextStarred);
            if (!writeStorage(STARRED_KEY, JSON.stringify(nextStarred))) setStorageError(true);
        }
        const updatedCategories = [...new Set(pendingSheetUpdate.questions.map(question => question.category).filter(Boolean))];
        const oldCategories = pendingSheetUpdate.options.categories;
        const nextCategories = oldCategories === null || oldCategories.length === 0
            ? oldCategories
            : oldCategories.filter(category => updatedCategories.includes(category));
        const filteredCount = pendingSheetUpdate.questions.filter(question =>
            nextCategories !== null && (nextCategories.length === 0 || nextCategories.includes(question.category)),
        ).length;
        setQuestions(pendingSheetUpdate.questions);
        setOptions(previous => ({
            ...previous,
            categories: nextCategories,
            count: previous.count === "all" ? "all" : Math.min(Number(previous.count) || filteredCount, filteredCount).toString(),
        }));
        setError("");
        if (pendingSheetUpdate.options.source === "starred" && filteredCount === 0) {
            setSyncError("Nach dem Update sind keine markierten Fragen mehr vorhanden. Markiere im aktualisierten Sheet neue Fragen.");
        } else {
            setSyncError("");
        }
        setPendingSheetUpdate(null);
    }
    function keepCachedQuestions() {
        setPendingSheetUpdate(null);
    }
    function updateSession(update: (previous: Session) => Session) {
        setSession((previous) => (previous ? update(previous) : previous));
    }
    function updateAnswer(patch: Partial<AnswerState>) {
        updateSession((previous) => ({
            ...previous,
            answers: previous.answers.map((answer, i) =>
                i === previous.current ? { ...answer, ...patch } : answer,
            ),
        }));
    }
    function cancelFeedback(index?: number) {
        if (index === undefined) {
            feedbackRequests.current.forEach((controller) => controller.abort());
            feedbackRequests.current.clear();
            setFeedbackStatus({});
            return;
        }
        feedbackRequests.current.get(index)?.abort();
        feedbackRequests.current.delete(index);
        setFeedbackStatus((previous) => {
            const next = { ...previous };
            delete next[index];
            return next;
        });
    }
    function changeGeminiEnabled(enabled: boolean) {
        if (!enabled) cancelFeedback();
        setGeminiEnabled(enabled);
    }
    function changeGeminiKey(key: string) {
        cancelFeedback();
        setGeminiKey(key);
        try {
            if (key) localStorage.setItem(GEMINI_KEY, key);
            else localStorage.removeItem(GEMINI_KEY);
            setGeminiStorageError("");
        } catch {
            setGeminiStorageError(
                "Der API-Key konnte nicht im Browser gespeichert oder gelöscht werden. Prüfe deine Browser-Einstellungen.",
            );
        }
    }
    function deleteGeminiKey() {
        cancelFeedback();
        try {
            localStorage.removeItem(GEMINI_KEY);
            setGeminiKey("");
            setGeminiStorageError("");
        } catch {
            setGeminiStorageError(
                "Der gespeicherte API-Key konnte nicht gelöscht werden. Prüfe deine Browser-Einstellungen.",
            );
        }
    }
    async function requestFeedback() {
        if (!session || !geminiEnabled) return;
        const index = session.current;
        const answer = session.answers[index];
        if (!geminiKey.trim()) {
            setFeedbackStatus((previous) => ({
                ...previous,
                [index]: {
                    loading: false,
                    error: "Bitte gib in den Gemini-Einstellungen deinen API-Key ein.",
                },
            }));
            return;
        }
        if (!answer.input.trim()) {
            setFeedbackStatus((previous) => ({
                ...previous,
                [index]: {
                    loading: false,
                    error: "Bitte gib zuerst eine Antwort ein.",
                },
            }));
            return;
        }
        cancelFeedback(index);
        const controller = new AbortController();
        feedbackRequests.current.set(index, controller);
        setFeedbackStatus((previous) => ({
            ...previous,
            [index]: { loading: true },
        }));
        const question = session.questions[index];
        const questionSet = session.questions;
        try {
            const feedback = await getGeminiFeedback(
                geminiKey,
                {
                    correctAnswer: question.answer,
                    userAnswer: answer.input,
                    comment: question.comment,
                },
                controller.signal,
            );
            if (controller.signal.aborted) return;
            setSession((previous) =>
                previous &&
                    previous.questions === questionSet &&
                    previous.answers[index]?.input === answer.input &&
                    previous.answers[index]?.revealed
                    ? {
                        ...previous,
                        answers: previous.answers.map((item, i) =>
                            i === index ? { ...item, feedback } : item,
                        ),
                    }
                    : previous,
            );
            setFeedbackStatus((previous) => {
                const next = { ...previous };
                delete next[index];
                return next;
            });
        } catch (error) {
            if (!controller.signal.aborted)
                setFeedbackStatus((previous) => ({
                    ...previous,
                    [index]: {
                        loading: false,
                        error:
                            error instanceof TypeError
                                ? "Gemini konnte nicht erreicht werden. Prüfe deine Internetverbindung."
                                : error instanceof Error
                                    ? error.message
                                    : "Das Feedback konnte nicht geladen werden.",
                    },
                }));
        } finally {
            if (feedbackRequests.current.get(index) === controller)
                feedbackRequests.current.delete(index);
        }
    }
    function revealAnswer() {
        updateAnswer({ revealed: true });
        if (geminiEnabled) void requestFeedback();
    }
    function restartSession() {
        cancelFeedback();
        updateSession((previous) => {
            const remaining =
                previous.options.source === "starred"
                    ? previous.questions.filter((question) =>
                        starredKeys.includes(questionKey(question)),
                    )
                    : previous.questions;
            if (!remaining.length) return previous;
            const nextQuestions =
                previous.options.order === "random"
                    ? shuffled(remaining)
                    : [...remaining];
            return {
                ...previous,
                questions: nextQuestions,
                current: 0,
                answers: nextQuestions.map(() => ({
                    input: "",
                    revealed: false,
                    flipped: false,
                })),
            };
        });
    }
    function backToSetup() {
        cancelFeedback();
        if (session) setOptions(session.options);
        setSession(null);
    }
    function toggleStar(question: Question) {
        if (!currentSheetKey) return;
        const key = questionKey(question);
        const nextKeys = starredKeys.includes(key)
            ? starredKeys.filter((item) => item !== key)
            : [...starredKeys, key];
        const next = { ...starred, [currentSheetKey]: nextKeys };
        setStarred(next);
        if (!writeStorage(STARRED_KEY, JSON.stringify(next))) setStorageError(true);
    }

    const currentQuestion = session?.questions[session.current];
    const currentAnswer = session?.answers[session.current];
    const feedback = currentAnswer?.feedback;
    const rating =
        feedback && typeof feedback === "object" ? feedback.bewertung : undefined;
    const feedbackText =
        typeof feedback === "string" ? feedback : feedback?.feedback;
    const noStarredQuestions =
        session?.options.source === "starred" &&
        !session.questions.some((question) =>
            starredKeys.includes(questionKey(question)),
        );
    const countInvalid =
        options.count !== "all" &&
        (!Number.isInteger(Number(options.count)) ||
            Number(options.count) < 1 ||
            Number(options.count) > filtered.length);
    function openPrivacy() {
        if (legalDetails.current) legalDetails.current.open = true;
    }
    const geminiSettings = (
        <GeminiSettings
            enabled={geminiEnabled}
            apiKey={geminiKey}
            storageError={geminiStorageError}
            onEnabledChange={changeGeminiEnabled}
            onApiKeyChange={changeGeminiKey}
            onDeleteKey={deleteGeminiKey}
            onOpenPrivacy={openPrivacy}
        />
    );

    return (
        <div className="min-h-screen flex flex-col bg-page text-ink">
            <header className="h-19 border-b border-header-border bg-header max-tablet:h-16.25">
                <div className="mx-auto flex h-full max-w-280 items-center justify-between px-7 max-tablet:gap-3 max-tablet:px-4.5">
                    <a
                        className="flex min-w-0 items-center gap-2.5 type-brand font-bold tracking-brand text-brand-ink no-underline max-tablet:type-brand-mobile max-tablet:tracking-brand-mobile"
                        href={import.meta.env.BASE_URL}
                        onClick={(event) => {
                            event.preventDefault();
                            if (session) backToSetup();
                        }}
                    >
                        <span className="grid h-8.5 w-8.5 shrink-0 place-items-center rounded-mark bg-brand-mark font-mark type-question-mobile font-normal leading-none text-white" aria-hidden="true">
                            §
                        </span>
                        <span>Leistungsgruppe Strafrecht</span>
                    </a>
                </div>
            </header>
            <main className="mx-auto w-[min(100%-36px,720px)] flex-1 pb-12.5">
                {storageError && (
                    <div className="mt-5 rounded-control bg-warning-bg px-4 py-3 type-label text-warning-ink" role="alert">
                        Dein Browser konnte nicht lokal speichern. Dein Fortschritt könnte
                        verloren gehen.
                    </div>
                )}
                {!session ? (
                    <>
                        <div className="pb-8.5 pt-12 text-center max-tablet:pb-7 max-tablet:pt-8">
                            <h1 className="mx-0 my-4.25 font-display type-hero font-normal leading-headline tracking-title max-tablet:type-hero-mobile">
                                Lerneinheit <em className="font-normal text-hero-accent">erstellen</em>
                            </h1>
                            <p className="mx-auto max-w-107.5 type-body leading-description text-muted-ink max-tablet:type-body-sm">Fragensetz hinzufügen und konfigurieren</p>
                        </div>
                        <section className={cardClass} aria-label="Lerneinheit einrichten">
                            {savedSheets.length > 0 && !addingSheet && (
                                <div className="mb-5 rounded-panel border border-panel-border bg-panel-bg p-3.75">
                                    <label className={settingLabelClass} htmlFor="saved-sheet">
                                        Gespeicherte Fragensets
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <select
                                            id="saved-sheet"
                                            className="h-11 min-w-0 flex-1 rounded-control border border-control-border bg-panel-bg px-3 type-label text-control-ink"
                                            value={selectedSheetId}
                                            onChange={(event) => selectSheet(event.target.value)}
                                        >
                                            {savedSheets.map((sheet) => (
                                                <option key={sheet.id} value={sheet.id}>
                                                    {sheet.label}
                                                </option>
                                            ))}
                                        </select>
                                        <Button
                                            variant="outline"
                                            onClick={() => {
                                                setAddingSheet(true);
                                                setSheetLabel("");
                                                setSheetUrl("");
                                                setSheetError("");
                                            }}
                                        >
                                            Neues Fragenset
                                        </Button>
                                    </div>
                                </div>
                            )}
                            {error && <p className={errorClass} role="alert">{error}</p>}
                            {options.url.trim() && (
                                <>
                                    <div>
                                        <div className="mb-5">
                                            <span className={settingLabelClass}>Fragen auswählen</span>
                                            <div className="flex gap-1 rounded-panel bg-segment-bg p-1" aria-label="Fragenauswahl">
                                                <ToggleButton
                                                    type="button"
                                                    aria-pressed={!useStarred}
                                                    onClick={() => updateOptions({ source: "chapters" })}
                                                >
                                                    <Layers2 size={16} /> {categories.length ? "Nach Kapiteln" : "Alle Fragen"}
                                                </ToggleButton>
                                                <ToggleButton
                                                    type="button"
                                                    aria-pressed={useStarred}
                                                    onClick={() => {
                                                        setCategoryOpen(false);
                                                        updateOptions({ source: "starred" });
                                                    }}
                                                >
                                                    <Star size={16} /> Markierte Fragen
                                                </ToggleButton>
                                            </div>
                                        </div>
                                        {useStarred ? (
                                            <div className="flex items-start gap-3 rounded-panel border border-selection-border bg-selection-bg p-3.75 text-selection-ink" role="status">
                                                <Star className="shrink-0" size={17} />
                                                <div>
                                                    <strong className="block type-label">
                                                        {starredQuestions.length}{" "}
                                                        {starredQuestions.length === 1
                                                            ? "markierte Frage"
                                                            : "markierte Fragen"}
                                                    </strong>
                                                    <p className="mb-0 mt-1.25 type-caption leading-feedback text-selection-muted">
                                                        {starredQuestions.length
                                                            ? "Alle markierten Fragen dieses Tabellenblatts werden verwendet."
                                                            : "Markiere Fragen während einer Lerneinheit, um sie hier zu üben."}
                                                    </p>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className={`grid gap-3.75 max-tablet:grid-cols-1 ${categories.length ? "grid-cols-2" : "grid-cols-1"}`}>
                                                <div className={categories.length ? undefined : "hidden"}>
                                                    <label
                                                        className={settingLabelClass}
                                                        htmlFor="category-trigger"
                                                    >
                                                        Kapitel
                                                    </label>
                                                    <div className="relative">
                                                        <button
                                                            id="category-trigger"
                                                            type="button"
                                                            className="flex h-11.5 w-full items-center justify-between rounded-control border border-control-border bg-panel-bg px-3.25 !type-label text-control-ink"
                                                            onClick={() => setCategoryOpen(!categoryOpen)}
                                                            aria-expanded={categoryOpen}
                                                            disabled={!categories.length}
                                                        >
                                                            <span>
                                                                {options.categories === null
                                                                    ? "Keine Kapitel"
                                                                    : options.categories.length === 0 ||
                                                                        options.categories.length ===
                                                                        categories.length
                                                                        ? "Alle Kapitel"
                                                                        : `${options.categories.length} ausgewählt`}
                                                            </span>
                                                            <ChevronDown size={16} />
                                                        </button>
                                                        {categoryOpen && categories.length > 0 && (
                                                            <div className="absolute left-0 right-0 top-12.75 z-5 max-h-52.5 overflow-auto rounded-panel border border-panel-border bg-white p-1.75 shadow-menu">
                                                                <label className="flex cursor-pointer items-center gap-2.25 p-2 type-label wrap-anywhere">
                                                                    <Checkbox
                                                                        checked={
                                                                            options.categories !== null &&
                                                                            (options.categories.length === 0 ||
                                                                                options.categories.length ===
                                                                                categories.length)
                                                                        }
                                                                        onCheckedChange={(checked) =>
                                                                            changeCategories(checked ? [] : null)
                                                                        }
                                                                    />{" "}
                                                                    Alle Kapitel
                                                                </label>
                                                                {categories.map((category) => {
                                                                    const selectedCategories =
                                                                        options.categories === null
                                                                            ? []
                                                                            : options.categories.length === 0
                                                                                ? categories
                                                                                : options.categories;
                                                                    const selected =
                                                                        selectedCategories.includes(category);
                                                                    return (
                                                                        <label className="flex cursor-pointer items-center gap-2.25 p-2 type-label wrap-anywhere" key={category}>
                                                                            <Checkbox
                                                                                checked={selected}
                                                                                onCheckedChange={(checked) => {
                                                                                    const next = checked
                                                                                        ? [...selectedCategories, category]
                                                                                        : selectedCategories.filter(
                                                                                            (c) => c !== category,
                                                                                        );
                                                                                    changeCategories(
                                                                                        next.length ? next : null,
                                                                                    );
                                                                                }}
                                                                            />{" "}
                                                                            {category}
                                                                        </label>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div>
                                                    <label className={settingLabelClass} htmlFor="count">
                                                        Anzahl der Fragen
                                                    </label>
                                                    <div className="flex h-11.5 items-center gap-2 rounded-control border border-control-border bg-panel-bg px-3.25 text-count-icon focus-within:border-control-focus">
                                                        <input
                                                            id="count"
                                                            className="w-full min-w-0 border-0 bg-transparent !type-body-sm text-input-ink outline-none placeholder:text-placeholder"
                                                            type="number"
                                                            min="1"
                                                            max={filtered.length || undefined}
                                                            value={
                                                                options.count === "all"
                                                                    ? questions.length
                                                                        ? String(filtered.length)
                                                                        : ""
                                                                    : options.count
                                                            }
                                                            onChange={(event) =>
                                                                updateOptions({ count: event.target.value })
                                                            }
                                                            disabled={!filtered.length}
                                                        />
                                                        <span className="whitespace-nowrap type-caption text-count-muted">/ {filtered.length}</span>
                                                    </div>
                                                    {countInvalid && filtered.length > 0 && (
                                                        <p className={errorClass}>
                                                            Bitte eine Zahl zwischen 1 und {filtered.length}{" "}
                                                            eingeben.
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                        <div className="mt-5.5">
                                            <span className={settingLabelClass}>Reihenfolge</span>
                                            <div className="flex gap-1 rounded-panel bg-segment-bg p-1">
                                                <ToggleButton
                                                    type="button"
                                                    aria-pressed={options.order === "random"}
                                                    onClick={() => updateOptions({ order: "random" })}
                                                >
                                                    <Shuffle size={16} /> Zufällig
                                                </ToggleButton>
                                                <ToggleButton
                                                    type="button"
                                                    aria-pressed={options.order === "ordered"}
                                                    onClick={() => updateOptions({ order: "ordered" })}
                                                >
                                                    <span className="type-symbol leading-2.5">≡</span> Der Reihe nach
                                                </ToggleButton>
                                            </div>
                                        </div>
                                        <div className="mt-5.5">
                                            <span className={settingLabelClass}>Lernmodus</span>
                                            <div className="grid grid-cols-2 gap-3.75 max-tablet:grid-cols-1">
                                                <ToggleButton
                                                    type="button"
                                                    variant="mode"
                                                    aria-pressed={options.mode === "written"}
                                                    onClick={() => updateOptions({ mode: "written" })}
                                                >
                                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-mode-icon-bg text-mode-icon-ink">
                                                        <ClipboardPenLine size={19} />
                                                    </span>
                                                    <span>
                                                        <strong className="block type-caption">Antwort schreiben</strong>
                                                        <small className="mt-1.25 block type-overline text-mode-muted">Wissen aktiv abrufen</small>
                                                    </span>
                                                    <span className="ml-auto h-3.5 w-3.5 shrink-0 rounded-full border border-radio-border group-aria-pressed:border-4 group-aria-pressed:border-radio-selected" />
                                                </ToggleButton>
                                                <ToggleButton
                                                    type="button"
                                                    variant="mode"
                                                    aria-pressed={options.mode === "flip"}
                                                    onClick={() => updateOptions({ mode: "flip" })}
                                                >
                                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-mode-icon-bg text-mode-icon-ink">
                                                        <Layers2 size={19} />
                                                    </span>
                                                    <span>
                                                        <strong className="block type-caption">Flip Cards</strong>
                                                        <small className="mt-1.25 block type-overline text-mode-muted">Karten umdrehen</small>
                                                    </span>
                                                    <span className="ml-auto h-3.5 w-3.5 shrink-0 rounded-full border border-radio-border group-aria-pressed:border-4 group-aria-pressed:border-radio-selected" />
                                                </ToggleButton>
                                            </div>
                                        </div>
                                        {geminiSettings}
                                    </div>
                                    <Button
                                        className="mt-6.75 h-12 w-full"
                                        onClick={start}
                                        disabled={
                                            loading || syncingSheet || !!pendingSheetUpdate ||
                                            !availableQuestions.length ||
                                            (!useStarred && countInvalid)
                                        }
                                    >
                                        {syncingSheet ? <><LoaderCircle className="animate-spin" size={17} /> Prüfe Aktualisierungen…</> : <>Lerneinheit starten <ArrowRight size={18} /></>}
                                    </Button>
                                    {syncError && <p className="mt-2 text-center type-caption text-error-ink" role="alert">{syncError}</p>}
                                    <p className="mb-0 mt-3 text-center type-overline text-save-hint">
                                        Dein Fortschritt wird automatisch auf diesem Gerät
                                        gespeichert.
                                    </p>
                                </>
                            )}
                        </section>
                    </>
                ) : (
                    currentQuestion &&
                    currentAnswer && (
                        <>
                            <div className="mt-7.5 flex items-center justify-between">
                                <Button variant="ghost" onClick={backToSetup}>
                                    <ArrowLeft size={17} /> Zur Übersicht
                                </Button>
                                <div className="flex items-center gap-2 type-label text-session-status">
                                    <span className="h-1.75 w-1.75 rounded-full bg-session-dot" /> Lerneinheit läuft
                                </div>
                            </div>
                            <div className="mb-5.75 mt-8.75 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                                <div className="col-span-full flex items-center justify-start gap-1.75 type-overline font-bold tracking-eyebrow text-eyebrow-ink">LERNMODUS</div>
                                <h1 className="col-start-1 row-start-2 my-3 font-display type-session font-normal leading-headline tracking-title max-tablet:type-session-mobile">Deine Lerneinheit</h1>
                                <div className="col-start-2 row-start-2 whitespace-nowrap text-right text-counter-muted">
                                    <strong className="font-display-compact type-counter font-normal text-counter-ink">
                                        {String(session.current + 1).padStart(2, "0")}
                                    </strong>
                                    <span className="type-count">
                                        {" "}
                                        / {String(session.questions.length).padStart(2, "0")}
                                    </span>
                                </div>
                                <p className="col-start-1 row-start-3 m-0 max-w-107.5 type-label leading-description text-muted-ink">Fragen beantworten und abhaken.</p>
                                <small className="col-start-2 row-start-3 whitespace-nowrap text-right type-micro tracking-counter-label text-counter-muted">FRAGEN</small>
                            </div>
                            <div
                                className="h-1.5 overflow-hidden rounded-md bg-progress-track"
                                role="progressbar"
                                aria-label="Aktuelle Frage"
                                aria-valuemin={1}
                                aria-valuemax={session.questions.length}
                                aria-valuenow={session.current + 1}
                            >
                                <div
                                    className="h-full rounded-md bg-progress-fill transition-[width] duration-200"
                                    style={{
                                        width: `${((session.current + 1) / session.questions.length) * 100}%`,
                                    }}
                                />
                            </div>
                            <div className="mb-3.5 mt-7 flex items-center justify-between gap-3 max-tablet:flex-col max-tablet:items-start">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <span className="rounded-pill bg-category-bg px-3 py-2 type-overline font-bold text-category-ink wrap-anywhere empty:hidden">
                                        {currentQuestion.category}
                                    </span>
                                    <button
                                        type="button"
                                        className="fixed bottom-[max(20px,env(safe-area-inset-bottom))] right-[max(20px,calc((100vw-720px)/2))] z-5 inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-star-border bg-white px-4 !type-caption !font-bold text-star-ink shadow-star hover:border-star-hover aria-pressed:border-star-active-border aria-pressed:bg-star-active-bg aria-pressed:text-star-active-ink"
                                        aria-pressed={starredKeys.includes(
                                            questionKey(currentQuestion),
                                        )}
                                        aria-label={
                                            starredKeys.includes(questionKey(currentQuestion))
                                                ? "Markierung entfernen"
                                                : "Frage markieren"
                                        }
                                        onClick={() => toggleStar(currentQuestion)}
                                    >
                                        <Star
                                            size={17}
                                            fill={
                                                starredKeys.includes(questionKey(currentQuestion))
                                                    ? "currentColor"
                                                    : "none"
                                            }
                                        />{" "}
                                        <span>
                                            {starredKeys.includes(questionKey(currentQuestion))
                                                ? "Markiert"
                                                : "Markieren"}
                                        </span>
                                    </button>
                                </div>
                                <div className="flex rounded-control border border-divider bg-white p-0.75" aria-label="Lernmodus">
                                    <ToggleButton
                                        variant="compact"
                                        aria-pressed={session.options.mode === "written"}
                                        onClick={() =>
                                            updateSession((prev) => ({
                                                ...prev,
                                                options: { ...prev.options, mode: "written" },
                                            }))
                                        }
                                    >
                                        <ClipboardPenLine size={15} /> Schreiben
                                    </ToggleButton>
                                    <ToggleButton
                                        variant="compact"
                                        aria-pressed={session.options.mode === "flip"}
                                        onClick={() =>
                                            updateSession((prev) => ({
                                                ...prev,
                                                options: { ...prev.options, mode: "flip" },
                                            }))
                                        }
                                    >
                                        <Layers2 size={15} /> Flip Card
                                    </ToggleButton>
                                </div>
                            </div>
                            <section className={`${cardClass} min-h-78.75`} ref={questionCard}>
                                <div className="flex justify-between type-overline font-bold tracking-counter-label text-card-eyebrow">
                                    {session.options.mode === "flip" && currentAnswer.flipped
                                        ? "DIE ANTWORT"
                                        : "DIE FRAGE"}
                                </div>
                                {session.options.mode === "flip" ? (
                                    <button
                                        className="flex min-h-57.5 w-full flex-col border-0 bg-transparent p-0 text-left"
                                        onClick={() =>
                                            updateAnswer({ flipped: !currentAnswer.flipped })
                                        }
                                    >
                                        <span
                                            className={`${questionTextClass} w-full ${currentAnswer.flipped ? "!font-sans !type-answer max-tablet:!type-symbol" : ""}`}
                                        >
                                            {currentAnswer.flipped
                                                ? currentQuestion.answer
                                                : currentQuestion.question}
                                        </span>
                                        {currentAnswer.flipped && currentQuestion.comment && (
                                            <span className="flex w-full flex-col gap-2 whitespace-pre-wrap rounded-control bg-note-bg p-3.5 type-body-sm leading-note wrap-anywhere">
                                                <strong className="type-caption text-note-ink">Notiz</strong>
                                                {currentQuestion.comment}
                                            </span>
                                        )}
                                        <span className="mx-auto mb-0 mt-auto flex items-center justify-center gap-2 pt-6.25 type-caption text-flip-hint">
                                            <RotateCcw size={15} /> Klicken, um die Karte umzudrehen
                                        </span>
                                    </button>
                                ) : (
                                    <>
                                        <h2 className={questionTextClass}>
                                            {currentQuestion.question}
                                        </h2>
                                        <div>
                                            <label className={settingLabelClass} htmlFor="answer">
                                                Deine Antwort
                                            </label>
                                            <textarea
                                                id="answer"
                                                className="block min-h-30 w-full resize-y rounded-panel border border-panel-border bg-textarea-bg p-3.5 !type-body-sm !leading-note text-textarea-ink placeholder:text-placeholder"
                                                placeholder="Schreibe hier deine Antwort ..."
                                                value={currentAnswer.input}
                                                onChange={(event) => {
                                                    cancelFeedback(session.current);
                                                    updateAnswer({
                                                        input: event.target.value,
                                                        feedback: undefined,
                                                    });
                                                }}
                                            />
                                            <p className="mb-5.5 mt-2.25 type-caption text-answer-hint">
                                                Gib deine Antwort ein und vergleiche sie anschließend.
                                            </p>
                                        </div>
                                        {currentAnswer.revealed ? (
                                            <div
                                                className={`rounded-panel border px-4.5 py-4 ${rating === "richtig" ? "border-correct-border bg-correct-bg text-correct-ink" : rating === "teilweise" ? "border-partial-border bg-partial-bg text-partial-ink" : rating === "falsch" ? "border-incorrect-border bg-incorrect-bg text-incorrect-ink" : "border-feedback-border bg-feedback-bg text-correct-ink"}`}
                                            >
                                                {(geminiEnabled || feedbackText) && (
                                                    <div className="mb-3.5 border-b border-feedback-divider pb-3.5" aria-live="polite">
                                                        <div className={solutionLabelClass}>
                                                            GEMINI-FEEDBACK
                                                            {rating && (
                                                                <span className="text-right type-caption tracking-normal">
                                                                    {rating === "richtig"
                                                                        ? "Richtig"
                                                                        : rating === "teilweise"
                                                                            ? "Teilweise richtig"
                                                                            : rating === "falsch"
                                                                                ? "Falsch"
                                                                                : "Nicht eindeutig bewertbar"}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {feedbackStatus[session.current]?.loading ? (
                                                            <p className="mt-2.5 flex items-center gap-2 type-label text-feedback-loading">
                                                                <LoaderCircle className="animate-spin" size={15} />{" "}
                                                                Feedback wird geladen …
                                                            </p>
                                                        ) : (
                                                            <>
                                                                {feedbackText && (
                                                                    <p className="mt-2.5 whitespace-pre-wrap type-body-sm leading-copy text-feedback-ink wrap-anywhere">
                                                                        {feedbackText}
                                                                    </p>
                                                                )}
                                                                {feedbackStatus[session.current]?.error && (
                                                                    <p className={errorClass} role="alert">
                                                                        {feedbackStatus[session.current].error}
                                                                    </p>
                                                                )}
                                                                {geminiEnabled && !feedbackText && (
                                                                    <Button
                                                                        variant="outline"
                                                                        className="mt-2.5"
                                                                        onClick={() => void requestFeedback()}
                                                                    >
                                                                        {feedbackStatus[session.current]?.error
                                                                            ? "Erneut versuchen"
                                                                            : "Feedback anfordern"}
                                                                    </Button>
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                )}
                                                <div>
                                                    <div className={solutionLabelClass}>
                                                        DIE RICHTIGE ANTWORT
                                                    </div>
                                                    <p className="mt-2.5 whitespace-pre-wrap type-body-sm leading-copy text-ink wrap-anywhere">{currentQuestion.answer}</p>
                                                    {currentQuestion.comment && (
                                                        <div className="mt-3.5 flex flex-col gap-1.25 border-t border-note-border pt-3">
                                                            <strong className="type-caption text-note-ink">Notiz</strong>
                                                            <span className="whitespace-pre-wrap type-body-sm leading-copy text-ink wrap-anywhere">{currentQuestion.comment}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ) : (
                                            <Button onClick={revealAnswer}>
                                                Antwort aufdecken <ArrowRight size={17} />
                                            </Button>
                                        )}
                                    </>
                                )}
                            </section>
                            <div className="mb-5 mt-5 flex items-center justify-between max-tablet:mb-10">
                                {session.current === 0 ? (
                                    <Button variant="outline" onClick={backToSetup}>
                                        <ArrowLeft size={17} /> Zur Übersicht
                                    </Button>
                                ) : (
                                    <Button
                                        variant="outline"
                                        onClick={() =>
                                            updateSession((prev) => ({
                                                ...prev,
                                                current: prev.current - 1,
                                            }))
                                        }
                                    >
                                        <ArrowLeft size={17} /> Zurück
                                    </Button>
                                )}
                                <span className="type-caption text-pagination-ink">
                                    {session.current + 1} von {session.questions.length}
                                </span>
                                {session.current === session.questions.length - 1 ? (
                                    noStarredQuestions ? (
                                        <Button onClick={backToSetup}>
                                            Zur Übersicht <ArrowRight size={17} />
                                        </Button>
                                    ) : (
                                        <Button onClick={restartSession}>
                                            Nochmal starten <RotateCcw size={17} />
                                        </Button>
                                    )
                                ) : (
                                    <Button
                                        onClick={() => {
                                            scrollToQuestion.current = true;
                                            updateSession((prev) => ({
                                                ...prev,
                                                current: prev.current + 1,
                                            }));
                                        }}
                                    >
                                        Weiter <ArrowRight size={17} />
                                    </Button>
                                )}
                            </div>
                            {session.options.mode === "written" && (
                                <details className="mb-20 mt-0 rounded-panel border border-divider bg-white px-3.75 py-3 [&>div]:!mt-3">
                                    <summary className="cursor-pointer type-label font-bold text-settings-ink">
                                        Gemini-AI-Feedback einstellen{" "}
                                        {geminiEnabled ? "· Aktiviert" : "· Deaktiviert"}
                                    </summary>
                                    {geminiSettings}
                                </details>
                            )}
                        </>
                    )
                )}
            </main>
            <aside className="mx-auto w-[min(100%-36px,720px)] pb-22.5" aria-label="Rechtliche Hinweise">
                <details className="group border-t border-legal-border text-legal-ink" ref={legalDetails}>
                    <summary className="flex min-h-12.5 cursor-pointer list-none items-center justify-between gap-3 type-label font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                        Impressum und Datenschutzerklärung{" "}
                        <ChevronDown className="transition-transform duration-150 group-open:rotate-180" size={16} aria-hidden="true" />
                    </summary>
                    <div className="pb-3.5 type-label leading-copy text-legal-copy [&_h2]:mb-1.75 [&_h2]:mt-0 [&_h2]:type-body-sm [&_h2]:font-bold [&_h2]:text-legal-heading [&_p]:mb-2.5 [&_p]:mt-0">
                        <section>
                            <h2>Impressum</h2>
                            <p>
                                <a className="text-link underline wrap-anywhere" href="mailto:daniel.hufler@gmail.com">
                                    daniel.hufler@gmail.com
                                </a>
                            </p>
                        </section>
                        <section className="mt-5 scroll-mt-5" id="datenschutz">
                            <h2>Datenschutzerklärung</h2>
                            <p>
                                <strong>Lokale Speicherung:</strong> Die App speichert die
                                Tabellen-URLs, zwischengespeicherte Sheet-Fragensets samt
                                SHA-256-Inhaltshash, ausgewählte
                                Fragen und Einstellungen, Lernfortschritt, Antworten,
                                Markierungen und gegebenenfalls Gemini-AI-Feedback im Local Storage deines Browsers. Ein
                                eingegebener Gemini-API-Key wird dort unverschlüsselt
                                gespeichert. Du kannst den Key in den Gemini-Einstellungen und
                                alle gespeicherten App-Daten über die Website-Daten deines
                                Browsers löschen.
                            </p>
                            <p>
                                <strong>Google Sheets:</strong> Zum Laden der Fragen verbindet
                                sich dein Browser direkt mit Google. Dabei werden die
                                Tabellen-ID und gegebenenfalls die Tabellenblatt-ID an Google
                                übertragen. Google erhält dabei auch technische Verbindungsdaten
                                wie deine IP-Adresse.
                            </p>
                            <p>
                                <strong>Gemini:</strong> Wenn du Gemini-AI-Feedback aktivierst,
                                sendet dein Browser beim Anfordern von Feedback deine Antwort,
                                die Musterantwort und die Anmerkung sowie deinen API-Key zur
                                Authentifizierung an Google. Dabei fallen ebenfalls technische
                                Verbindungsdaten an. Die weitere Verarbeitung durch Google
                                richtet sich nach den Bedingungen und Datenschutzhinweisen von
                                Google.
                            </p>
                            <p>
                                <strong>Hosting und Schriftarten:</strong> Die App wird über
                                GitHub Pages bereitgestellt. Dabei erhält GitHub technische
                                Verbindungsdaten wie deine IP-Adresse. Die Schriftarten werden
                                zusammen mit der App ausgeliefert; dafür wird keine Verbindung
                                zu Google Fonts hergestellt.
                            </p>
                        </section>
                    </div>
                </details>
            </aside>
            <Dialog
                open={Boolean(pendingSheetUpdate)}
                onOpenChange={(open) => {
                    if (!open) keepCachedQuestions();
                }}
            >
                <DialogPortal>
                    <DialogOverlay />
                    <DialogContent>
                        <div className={dialogIconClass}><LoaderCircle size={22} /></div>
                        <DialogTitle>Aktualisierung verfügbar</DialogTitle>
                        <DialogDescription>
                            Seit dem letzten Laden wurden Fragen im Google-Sheet geändert. Möchtest du die lokale Kopie jetzt aktualisieren?
                            {pendingSheetUpdate?.changedStarCount ? pendingSheetUpdate.changedStarCount === 1 ? " Eine markierte Frage passt möglicherweise nicht mehr und wird aus der Merkliste entfernt." : ` ${pendingSheetUpdate.changedStarCount} markierte Fragen passen möglicherweise nicht mehr und werden aus der Merkliste entfernt.` : " Markierungen unveränderter Fragen bleiben erhalten."}
                        </DialogDescription>
                        <div className={dialogActionsClass}>
                            <Button variant="outline" onClick={keepCachedQuestions}>Später aktualisieren</Button>
                            <Button onClick={useUpdatedQuestions}>Jetzt aktualisieren <ArrowRight size={16} /></Button>
                        </div>
                    </DialogContent>
                </DialogPortal>
            </Dialog>
            <Dialog
                open={addingSheet}
                onOpenChange={(open) => {
                    if (!open && savedSheets.length === 0) return;
                    setAddingSheet(open);
                }}
            >
                <DialogPortal>
                    <DialogOverlay />
                    <DialogContent
                        onEscapeKeyDown={(event) => {
                            if (savedSheets.length === 0) event.preventDefault();
                        }}
                        onInteractOutside={(event) => {
                            if (savedSheets.length === 0) event.preventDefault();
                        }}
                    >
                        <div className={dialogIconClass}>
                            <Link2 size={22} />
                        </div>
                        <DialogTitle>Fragenset hinzufügen</DialogTitle>
                        <DialogDescription>
                            Verknüpfe ein Google-Sheet und gib deinem Fragenset einen Namen.
                        </DialogDescription>
                        <label className={`${settingLabelClass} pt-4`} htmlFor="modal-sheet-label">
                            Name für dieses Fragenset
                        </label>
                        <Input
                            id="modal-sheet-label"
                            className="mb-4"
                            type="text"
                            placeholder="z. B. Strafrecht"
                            value={sheetLabel}
                            onChange={(event) => setSheetLabel(event.target.value)}
                        />
                        <label
                            className={`${settingLabelClass} mt-1`}
                            htmlFor="modal-sheet-url"
                        >
                            Google-Sheets-URL
                        </label>
                        <Input
                            id="modal-sheet-url"
                            type="url"
                            placeholder="https://docs.google.com/spreadsheets/d/..."
                            value={sheetUrl}
                            onChange={(event) => setSheetUrl(event.target.value)}
                        />
                        {sheetError && (
                            <p className="mb-2 mt-2 type-caption text-error-ink" role="alert">
                                {sheetError}
                            </p>
                        )}
                        <p className="mt-2 type-caption leading-note text-gemini-muted">
                            Das Google-Sheet muss freigegeben sein. Benötigte Spalten sind "Frage" und "Antwort". Optional "Kapitel" und "Anmerkung".
                        </p>
                        <div className={dialogActionsClass}>
                            {savedSheets.length > 0 && (
                                <Button
                                variant="outline"
                                onClick={() => {
                                    if (savedSheets.length) setAddingSheet(false);
                                }}
                            >
                                Abbrechen
                            </Button>
                            )}
                            <Button onClick={saveSheet}>
                                Sheet speichern <Check size={17} />
                            </Button>
                        </div>
                    </DialogContent>
                </DialogPortal>
            </Dialog>
            <Dialog
                open={resumeOpen}
                onOpenChange={(open) => {
                    if (open) setResumeOpen(true);
                }}
            >
                <DialogPortal>
                    <DialogOverlay />
                    <DialogContent
                        onEscapeKeyDown={(event) => event.preventDefault()}
                        onInteractOutside={(event) => event.preventDefault()}
                    >
                        <div className={dialogIconClass}>
                            <BookOpen size={22} />
                        </div>
                        <DialogTitle>Willkommen zurück!</DialogTitle>
                        <DialogDescription>
                            Du hast eine gespeicherte Lerneinheit. Möchtest du dort
                            weitermachen, wo du aufgehört hast?
                        </DialogDescription>
                        <div className={dialogActionsClass}>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setResumeOpen(false);
                                    try {
                                        localStorage.removeItem(SESSION_KEY);
                                    } catch {
                                        setStorageError(true);
                                    }
                                }}
                            >
                                Neu starten
                            </Button>
                            <Button
                                onClick={() => {
                                    if (saved) setSession(saved);
                                    setResumeOpen(false);
                                }}
                            >
                                Fortsetzen <ArrowRight size={16} />
                            </Button>
                        </div>
                    </DialogContent>
                </DialogPortal>
            </Dialog>
        </div>
    );
}
