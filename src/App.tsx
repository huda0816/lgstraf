import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, ClipboardPenLine, Layers2, Link2, LoaderCircle, RotateCcw, Shuffle, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { GeminiSettings } from '@/components/GeminiSettings'
import { getGeminiFeedback, type GeminiFeedback } from '@/lib/gemini'
import { loadSheet, parseSheetUrl, type Question } from '@/lib/sheets'

type Mode = 'written' | 'flip'
type Options = { url: string; categories: string[] | null; count: string; order: 'random' | 'ordered'; mode: Mode; source?: 'chapters' | 'starred' }
type AnswerState = { input: string; revealed: boolean; flipped: boolean; feedback?: string | GeminiFeedback }
type FeedbackStatus = { loading: boolean; error?: string }
type Session = { version: 1; options: Options; questions: Question[]; current: number; answers: AnswerState[] }
const SESSION_KEY = 'lernraum.session.v1'
const URL_KEY = 'lernraum.url'
const STARRED_KEY = 'lernraum.starred.v1'
const GEMINI_KEY = 'lernraum.gemini.key'
const blankOptions: Options = { url: '', categories: [], count: 'all', order: 'random', mode: 'written', source: 'chapters' }

function readStorage(key: string) { try { return localStorage.getItem(key) } catch { return null } }
function writeStorage(key: string, value: string) { try { localStorage.setItem(key, value); return true } catch { return false } }
function readStarred(): Record<string, string[]> {
    try {
        const data: unknown = JSON.parse(readStorage(STARRED_KEY) || '{}')
        if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
        return Object.fromEntries(Object.entries(data).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every(value => typeof value === 'string')))
    } catch { return {} }
}
function sheetKey(url: string) {
    try { const { id, gid } = parseSheetUrl(url); return JSON.stringify([id, gid]) } catch { return null }
}
function questionKey(question: Question) { return JSON.stringify([question.question, question.category]) }
function getSession(): Session | null {
    try {
        const data = JSON.parse(readStorage(SESSION_KEY) || 'null') as Session | null
        if (!data || data.version !== 1 || !Array.isArray(data.questions) || !data.questions.length || !Array.isArray(data.answers) || data.answers.length !== data.questions.length || !data.options || !Number.isInteger(data.current) || data.current < 0 || data.current >= data.questions.length) return null
        return data
    } catch { return null }
}
function shuffled<T>(items: T[]) {
    const result = [...items]
    for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[result[i], result[j]] = [result[j], result[i]] }
    return result
}

export default function App() {
    const [saved] = useState(getSession)
    const [resumeOpen, setResumeOpen] = useState(Boolean(saved))
    const [options, setOptions] = useState<Options>(() => ({ ...blankOptions, url: readStorage(URL_KEY) || '' }))
    const [session, setSession] = useState<Session | null>(null)
    const [questions, setQuestions] = useState<Question[]>([])
    const [starred, setStarred] = useState(readStarred)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [storageError, setStorageError] = useState(false)
    const [categoryOpen, setCategoryOpen] = useState(false)
    const [geminiEnabled, setGeminiEnabled] = useState(false)
    const [geminiKey, setGeminiKey] = useState(() => readStorage(GEMINI_KEY) || '')
    const [geminiStorageError, setGeminiStorageError] = useState('')
    const [feedbackStatus, setFeedbackStatus] = useState<Record<number, FeedbackStatus>>({})
    const feedbackRequests = useRef(new Map<number, AbortController>())
    const requestId = useRef(0)
    const legalDetails = useRef<HTMLDetailsElement>(null)
    const questionCard = useRef<HTMLElement>(null)
    const scrollToQuestion = useRef(false)

    useLayoutEffect(() => {
        if (scrollToQuestion.current && session) {
            scrollToQuestion.current = false
            const card = questionCard.current
            if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' })
        }
    }, [session?.current])

    useEffect(() => {
        const requests = feedbackRequests.current
        return () => { requests.forEach(controller => controller.abort()); requests.clear() }
    }, [])

    useEffect(() => {
        if (session || resumeOpen || !options.url.trim()) { setLoading(false); return }
        const request = ++requestId.current
        setQuestions([]); setError(''); setLoading(true)
        const timer = window.setTimeout(() => {
            loadSheet(options.url).then(data => { if (request === requestId.current) { setQuestions(data); setLoading(false) } }).catch((err: unknown) => { if (request === requestId.current) { setError(err instanceof Error ? err.message : 'Die Tabelle konnte nicht geladen werden.'); setLoading(false) } })
        }, 600)
        return () => { window.clearTimeout(timer); requestId.current++ }
    }, [options.url, session, resumeOpen])

    useEffect(() => { if (session && !writeStorage(SESSION_KEY, JSON.stringify(session))) setStorageError(true) }, [session])

    const categories = useMemo(() => [...new Set(questions.map(q => q.category))].sort((a, b) => a.localeCompare(b, 'de')), [questions])
    const filtered = useMemo(() => questions.filter(q => options.categories !== null && (options.categories.length === 0 || options.categories.includes(q.category))), [questions, options.categories])
    const currentSheetKey = sheetKey(session?.options.url ?? options.url)
    const starredKeys = currentSheetKey ? starred[currentSheetKey] ?? [] : []
    const starredQuestions = questions.filter(question => starredKeys.includes(questionKey(question)))
    const useStarred = options.source === 'starred'
    const availableQuestions = useStarred ? starredQuestions : filtered
    const updateOptions = (patch: Partial<Options>) => setOptions(current => ({ ...current, ...patch }))
    function changeUrl(url: string) { updateOptions({ url, categories: [], count: 'all' }); if (!writeStorage(URL_KEY, url)) setStorageError(true) }
    function changeCategories(nextCategories: string[] | null) {
        const available = questions.filter(question => nextCategories !== null && (nextCategories.length === 0 || nextCategories.includes(question.category))).length
        setOptions(current => ({ ...current, categories: nextCategories, count: current.count === 'all' || Number(current.count) > available || (current.categories === null && current.count === '0') ? String(available) : current.count }))
    }
    function start() {
        if (!availableQuestions.length) return
        const ordered = options.order === 'random' ? shuffled(availableQuestions) : [...availableQuestions]
        const count = useStarred || options.count === 'all' ? ordered.length : Number(options.count)
        if (!Number.isInteger(count) || count < 1 || count > ordered.length) return
        const chosen = ordered.slice(0, count)
        setSession({ version: 1, options: { ...options, count: useStarred ? options.count : String(count) }, questions: chosen, current: 0, answers: chosen.map(() => ({ input: '', revealed: false, flipped: false })) })
        writeStorage(URL_KEY, options.url)
    }
    function updateSession(update: (previous: Session) => Session) { setSession(previous => previous ? update(previous) : previous) }
    function updateAnswer(patch: Partial<AnswerState>) { updateSession(previous => ({ ...previous, answers: previous.answers.map((answer, i) => i === previous.current ? { ...answer, ...patch } : answer) })) }
    function cancelFeedback(index?: number) {
        if (index === undefined) { feedbackRequests.current.forEach(controller => controller.abort()); feedbackRequests.current.clear(); setFeedbackStatus({}); return }
        feedbackRequests.current.get(index)?.abort()
        feedbackRequests.current.delete(index)
        setFeedbackStatus(previous => { const next = { ...previous }; delete next[index]; return next })
    }
    function changeGeminiEnabled(enabled: boolean) { if (!enabled) cancelFeedback(); setGeminiEnabled(enabled) }
    function changeGeminiKey(key: string) {
        cancelFeedback()
        setGeminiKey(key)
        try {
            if (key) localStorage.setItem(GEMINI_KEY, key)
            else localStorage.removeItem(GEMINI_KEY)
            setGeminiStorageError('')
        } catch { setGeminiStorageError('Der API-Key konnte nicht im Browser gespeichert oder gelöscht werden. Prüfe deine Browser-Einstellungen.') }
    }
    function deleteGeminiKey() {
        cancelFeedback()
        try {
            localStorage.removeItem(GEMINI_KEY)
            setGeminiKey('')
            setGeminiStorageError('')
        } catch { setGeminiStorageError('Der gespeicherte API-Key konnte nicht gelöscht werden. Prüfe deine Browser-Einstellungen.') }
    }
    async function requestFeedback() {
        if (!session || !geminiEnabled) return
        const index = session.current
        const answer = session.answers[index]
        if (!geminiKey.trim()) { setFeedbackStatus(previous => ({ ...previous, [index]: { loading: false, error: 'Bitte gib in den Gemini-Einstellungen deinen API-Key ein.' } })); return }
        if (!answer.input.trim()) { setFeedbackStatus(previous => ({ ...previous, [index]: { loading: false, error: 'Bitte gib zuerst eine Antwort ein.' } })); return }
        cancelFeedback(index)
        const controller = new AbortController()
        feedbackRequests.current.set(index, controller)
        setFeedbackStatus(previous => ({ ...previous, [index]: { loading: true } }))
        const question = session.questions[index]
        const questionSet = session.questions
        try {
            const feedback = await getGeminiFeedback(geminiKey, { correctAnswer: question.answer, userAnswer: answer.input, comment: question.comment }, controller.signal)
            if (controller.signal.aborted) return
            setSession(previous => previous && previous.questions === questionSet && previous.answers[index]?.input === answer.input && previous.answers[index]?.revealed ? { ...previous, answers: previous.answers.map((item, i) => i === index ? { ...item, feedback } : item) } : previous)
            setFeedbackStatus(previous => { const next = { ...previous }; delete next[index]; return next })
        } catch (error) {
            if (!controller.signal.aborted) setFeedbackStatus(previous => ({ ...previous, [index]: { loading: false, error: error instanceof TypeError ? 'Gemini konnte nicht erreicht werden. Prüfe deine Internetverbindung.' : error instanceof Error ? error.message : 'Das Feedback konnte nicht geladen werden.' } }))
        } finally { if (feedbackRequests.current.get(index) === controller) feedbackRequests.current.delete(index) }
    }
    function revealAnswer() { updateAnswer({ revealed: true }); if (geminiEnabled) void requestFeedback() }
    function restartSession() {
        cancelFeedback()
        updateSession(previous => {
            const remaining = previous.options.source === 'starred' ? previous.questions.filter(question => starredKeys.includes(questionKey(question))) : previous.questions
            if (!remaining.length) return previous
            const nextQuestions = previous.options.order === 'random' ? shuffled(remaining) : [...remaining]
            return { ...previous, questions: nextQuestions, current: 0, answers: nextQuestions.map(() => ({ input: '', revealed: false, flipped: false })) }
        })
    }
    function backToSetup() { cancelFeedback(); if (session) setOptions(session.options); setSession(null) }
    function toggleStar(question: Question) {
        if (!currentSheetKey) return
        const key = questionKey(question)
        const nextKeys = starredKeys.includes(key) ? starredKeys.filter(item => item !== key) : [...starredKeys, key]
        const next = { ...starred, [currentSheetKey]: nextKeys }
        setStarred(next)
        if (!writeStorage(STARRED_KEY, JSON.stringify(next))) setStorageError(true)
    }

    const currentQuestion = session?.questions[session.current]
    const currentAnswer = session?.answers[session.current]
    const feedback = currentAnswer?.feedback
    const rating = feedback && typeof feedback === 'object' ? feedback.bewertung : undefined
    const feedbackText = typeof feedback === 'string' ? feedback : feedback?.feedback
    const noStarredQuestions = session?.options.source === 'starred' && !session.questions.some(question => starredKeys.includes(questionKey(question)))
    const countInvalid = options.count !== 'all' && (!Number.isInteger(Number(options.count)) || Number(options.count) < 1 || Number(options.count) > filtered.length)
    function openPrivacy() { if (legalDetails.current) legalDetails.current.open = true }
    const geminiSettings = <GeminiSettings enabled={geminiEnabled} apiKey={geminiKey} storageError={geminiStorageError} onEnabledChange={changeGeminiEnabled} onApiKeyChange={changeGeminiKey} onDeleteKey={deleteGeminiKey} onOpenPrivacy={openPrivacy} />

    return <div className="app-shell">
        <header className="site-header"><div className="header-inner"><a className="brand" href={import.meta.env.BASE_URL} onClick={event => { event.preventDefault(); if (session) backToSetup() }}><span className="brand-mark" aria-hidden="true">§</span><span>Leistungsgruppe Strafrecht</span></a></div></header>
        <main className="main-wrap">
            {storageError && <div className="alert" role="alert">Dein Browser konnte nicht lokal speichern. Dein Fortschritt könnte verloren gehen.</div>}
            {!session ? <>
                <div className="intro"><div className="eyebrow">LERNEINHEIT</div><h1>Lerneinheit <em>erstellen</em></h1><p>Verbinde deine Tabelle und wähle deine Lerneinstellungen.</p></div>
                <section className="setup-card" aria-label="Lerneinheit einrichten">
                    <div className="card-heading"><div className="heading-icon"><Layers2 size={20} /></div><div><h2>Deine Lerneinheit</h2><p>Wähle Fragen und Lernmodus.</p></div></div>
                    <div className="section-divider" />
                    <div className="field-block"><label className="field-label" htmlFor="sheet-url"><span className="step-number">01</span> Google Sheets verknüpfen</label><p className="field-hint">Füge den Link zu deinem gewünschten Tabellenblatt ein.</p><div className="input-wrap"><Link2 size={18} /><input id="sheet-url" type="url" placeholder="https://docs.google.com/spreadsheets/d/..." value={options.url} onChange={event => changeUrl(event.target.value)} autoComplete="url" />{loading && <LoaderCircle className="spin" size={18} />}{!loading && questions.length > 0 && <Check className="success-icon" size={18} />}</div><p className="help-text"><CircleHelp size={14} /> Das Tabellenblatt muss für alle mit dem Link freigegeben sein.</p><p className="help-text">Benötigte Spalten: Frage, Antwort und Kapitel. Anmerkung ist optional.</p><p className="help-text">Informationen zur Datenverarbeitung: <a className="privacy-link" href="#datenschutz" onClick={openPrivacy}>Datenschutzerklärung</a>.</p>{error && <p className="error-text" role="alert">{error}</p>}{questions.length > 0 && <p className="loaded-text"><Check size={14} /> {questions.length} Fragen erfolgreich geladen</p>}</div>
                    {options.url.trim() && <><div className="section-divider" /><div className="field-block"><div className="field-label"><span className="step-number">02</span> Lerneinheit anpassen</div><p className="field-hint">Passe die Lerneinheit an.</p>
                        <div className="setting source-setting"><span className="setting-label">Fragen auswählen</span><div className="segmented" aria-label="Fragenauswahl"><button type="button" aria-pressed={!useStarred} className={!useStarred ? 'selected' : ''} onClick={() => updateOptions({ source: 'chapters' })}><Layers2 size={16} /> Nach Kapiteln</button><button type="button" aria-pressed={useStarred} className={useStarred ? 'selected' : ''} onClick={() => { setCategoryOpen(false); updateOptions({ source: 'starred' }) }}><Star size={16} /> Markierte Fragen</button></div></div>
                        {useStarred ? <div className="starred-summary" role="status"><Star size={17} /><div><strong>{starredQuestions.length} {starredQuestions.length === 1 ? 'markierte Frage' : 'markierte Fragen'}</strong><p>{starredQuestions.length ? 'Alle markierten Fragen dieses Tabellenblatts werden verwendet.' : 'Markiere Fragen während einer Lerneinheit, um sie hier zu üben.'}</p></div></div> : <div className="settings-grid"><div className="setting"><label className="setting-label" htmlFor="category-trigger">Kapitel</label><div className="category-control"><button id="category-trigger" type="button" className="select-control" onClick={() => setCategoryOpen(!categoryOpen)} aria-expanded={categoryOpen} disabled={!categories.length}><span>{options.categories === null ? 'Keine Kapitel' : options.categories.length === 0 || options.categories.length === categories.length ? 'Alle Kapitel' : `${options.categories.length} ausgewählt`}</span><ChevronDown size={16} /></button>{categoryOpen && categories.length > 0 && <div className="category-menu"><label><Checkbox checked={options.categories !== null && (options.categories.length === 0 || options.categories.length === categories.length)} onCheckedChange={checked => changeCategories(checked ? [] : null)} /> Alle Kapitel</label>{categories.map(category => {
                            const selectedCategories = options.categories === null ? [] : options.categories.length === 0 ? categories : options.categories
                            const selected = selectedCategories.includes(category)
                            return <label key={category}><Checkbox checked={selected} onCheckedChange={checked => { const next = checked ? [...selectedCategories, category] : selectedCategories.filter(c => c !== category); changeCategories(next.length ? next : null) }} /> {category}</label>
                        })}</div>}</div></div><div className="setting"><label className="setting-label" htmlFor="count">Anzahl der Fragen</label><div className="count-control"><input id="count" type="number" min="1" max={filtered.length || undefined} value={options.count === 'all' ? (filtered.length ? String(filtered.length) : '') : options.count} onChange={event => updateOptions({ count: event.target.value })} disabled={!filtered.length} /><span>/ {filtered.length}</span></div>{countInvalid && filtered.length > 0 && <p className="error-text">Bitte eine Zahl zwischen 1 und {filtered.length} eingeben.</p>}</div></div>}
                        <div className="setting spaced"><span className="setting-label">Reihenfolge</span><div className="segmented"><button type="button" className={options.order === 'random' ? 'selected' : ''} onClick={() => updateOptions({ order: 'random' })}><Shuffle size={16} /> Zufällig</button><button type="button" className={options.order === 'ordered' ? 'selected' : ''} onClick={() => updateOptions({ order: 'ordered' })}><span className="list-icon">≡</span> Der Reihe nach</button></div></div>
                        <div className="setting spaced"><span className="setting-label">Lernmodus</span><div className="mode-grid"><button type="button" className={`mode-option ${options.mode === 'written' ? 'active' : ''}`} onClick={() => updateOptions({ mode: 'written' })}><span className="mode-icon"><ClipboardPenLine size={19} /></span><span><strong>Antwort schreiben</strong><small>Wissen aktiv abrufen</small></span><span className="radio-dot" /></button><button type="button" className={`mode-option ${options.mode === 'flip' ? 'active' : ''}`} onClick={() => updateOptions({ mode: 'flip' })}><span className="mode-icon"><Layers2 size={19} /></span><span><strong>Flip Cards</strong><small>Karten umdrehen</small></span><span className="radio-dot" /></button></div></div>
                        {geminiSettings}
                    </div><Button className="start-button" onClick={start} disabled={loading || !availableQuestions.length || (!useStarred && countInvalid)}>Lerneinheit starten <ArrowRight size={18} /></Button><p className="privacy-note">Dein Fortschritt wird automatisch auf diesem Gerät gespeichert.</p></>}
                </section>
            </> : currentQuestion && currentAnswer && <>
                <div className="study-top"><Button variant="ghost" onClick={backToSetup}><ArrowLeft size={17} /> Zur Übersicht</Button><div className="study-badge"><span className="status-dot" /> Lerneinheit läuft</div></div>
                <div className="study-heading"><div className="eyebrow">LERNMODUS</div><h1>Deine Lerneinheit</h1><div className="counter-value"><strong>{String(session.current + 1).padStart(2, '0')}</strong><span> / {String(session.questions.length).padStart(2, '0')}</span></div><p>Fragen beantworten und abhaken.</p><small className="counter-label">FRAGEN</small></div>
                <div className="progress-track" role="progressbar" aria-label="Aktuelle Frage" aria-valuemin={1} aria-valuemax={session.questions.length} aria-valuenow={session.current + 1}><div style={{ width: `${(session.current + 1) / session.questions.length * 100}%` }} /></div>
                <div className="study-toolbar"><div className="study-tools"><span className="chapter-pill">{currentQuestion.category}</span><button type="button" className={`star-button star-fab${starredKeys.includes(questionKey(currentQuestion)) ? ' is-starred' : ''}`} aria-pressed={starredKeys.includes(questionKey(currentQuestion))} aria-label={starredKeys.includes(questionKey(currentQuestion)) ? 'Markierung entfernen' : 'Frage markieren'} onClick={() => toggleStar(currentQuestion)}><Star size={17} fill={starredKeys.includes(questionKey(currentQuestion)) ? 'currentColor' : 'none'} /> <span>{starredKeys.includes(questionKey(currentQuestion)) ? 'Markiert' : 'Merken'}</span></button></div><div className="mode-switch" aria-label="Lernmodus"><button className={session.options.mode === 'written' ? 'active' : ''} onClick={() => updateSession(prev => ({ ...prev, options: { ...prev.options, mode: 'written' } }))}><ClipboardPenLine size={15} /> Schreiben</button><button className={session.options.mode === 'flip' ? 'active' : ''} onClick={() => updateSession(prev => ({ ...prev, options: { ...prev.options, mode: 'flip' } }))}><Layers2 size={15} /> Flip Card</button></div></div>
                <section className="study-card" ref={questionCard}><div className="question-label">{session.options.mode === 'flip' && currentAnswer.flipped ? 'DIE ANTWORT' : 'DIE FRAGE'}</div>{session.options.mode === 'flip' ? <button className="flip-content" onClick={() => updateAnswer({ flipped: !currentAnswer.flipped })}><span className={`question-text${currentAnswer.flipped ? ' flip-answer' : ''}`}>{currentAnswer.flipped ? currentQuestion.answer : currentQuestion.question}</span>{currentAnswer.flipped && currentQuestion.comment && <span className="comment-box"><strong>Notiz</strong>{currentQuestion.comment}</span>}<span className="flip-hint"><RotateCcw size={15} /> Klicken, um die Karte umzudrehen</span></button> : <>
                    <h2 className="question-text">{currentQuestion.question}</h2><div className="answer-area"><label className="setting-label" htmlFor="answer">Deine Antwort</label><textarea id="answer" placeholder="Schreibe hier deine Antwort ..." value={currentAnswer.input} onChange={event => { cancelFeedback(session.current); updateAnswer({ input: event.target.value, feedback: undefined }) }} /><p className="answer-hint">Gib deine Antwort ein und vergleiche sie anschließend.</p></div>
                    {currentAnswer.revealed ? <div className={`solution solution-${rating === 'richtig' || rating === 'teilweise' || rating === 'falsch' ? rating : 'neutral'}`}>
                        {(geminiEnabled || feedbackText) && <div className="solution-feedback" aria-live="polite"><div className="solution-label">GEMINI-FEEDBACK{rating && <span className="rating-label">{rating === 'richtig' ? 'Richtig' : rating === 'teilweise' ? 'Teilweise richtig' : rating === 'falsch' ? 'Falsch' : 'Nicht eindeutig bewertbar'}</span>}</div>{feedbackStatus[session.current]?.loading ? <p className="gemini-loading"><LoaderCircle className="spin" size={15} /> Feedback wird geladen …</p> : <>{feedbackText && <p className="gemini-feedback-text">{feedbackText}</p>}{feedbackStatus[session.current]?.error && <p className="error-text" role="alert">{feedbackStatus[session.current].error}</p>}{geminiEnabled && !feedbackText && <Button variant="outline" onClick={() => void requestFeedback()}>{feedbackStatus[session.current]?.error ? 'Erneut versuchen' : 'Feedback anfordern'}</Button>}</>}</div>}
                        <div className="solution-answer"><div className="solution-label">DIE RICHTIGE ANTWORT</div><p>{currentQuestion.answer}</p>{currentQuestion.comment && <div className="solution-comment"><strong>Notiz</strong><span>{currentQuestion.comment}</span></div>}</div>
                    </div> : <Button onClick={revealAnswer}>Antwort aufdecken <ArrowRight size={17} /></Button>}</>}</section>
                <div className="navigation"><Button variant="outline" disabled={session.current === 0} onClick={() => updateSession(prev => ({ ...prev, current: prev.current - 1 }))}><ArrowLeft size={17} /> Zurück</Button><span>{session.current + 1} von {session.questions.length}</span>{session.current === session.questions.length - 1 ? noStarredQuestions ? <Button onClick={backToSetup}>Zur Übersicht <ArrowRight size={17} /></Button> : <Button onClick={restartSession}>Nochmal starten <RotateCcw size={17} /></Button> : <Button onClick={() => { scrollToQuestion.current = true; updateSession(prev => ({ ...prev, current: prev.current + 1 })) }}>Weiter <ArrowRight size={17} /></Button>}</div>
                {session.options.mode === 'written' && <details className="gemini-study-settings"><summary>Gemini-Feedback einstellen {geminiEnabled ? '· Aktiviert' : '· Deaktiviert'}</summary>{geminiSettings}</details>}
            </>}
        </main>
        <aside className="legal-wrap" aria-label="Rechtliche Hinweise">
            <details className="legal-details" ref={legalDetails}>
                <summary>Impressum und Datenschutzerklärung <ChevronDown size={16} aria-hidden="true" /></summary>
                <div className="legal-content">
                    <section><h2>Impressum</h2><p><a href="mailto:daniel.hufler@gmail.com">daniel.hufler@gmail.com</a></p></section>
                    <section id="datenschutz"><h2>Datenschutzerklärung</h2>
                        <p><strong>Lokale Speicherung:</strong> Die App speichert die Tabellen-URL, ausgewählte Fragen und Einstellungen, Lernfortschritt, Antworten, Markierungen und gegebenenfalls Gemini-Feedback im Local Storage deines Browsers. Ein eingegebener Gemini-API-Key wird dort unverschlüsselt gespeichert. Du kannst den Key in den Gemini-Einstellungen und alle gespeicherten App-Daten über die Website-Daten deines Browsers löschen.</p>
                        <p><strong>Google Sheets:</strong> Zum Laden der Fragen verbindet sich dein Browser direkt mit Google. Dabei werden die Tabellen-ID und gegebenenfalls die Tabellenblatt-ID an Google übertragen. Google erhält dabei auch technische Verbindungsdaten wie deine IP-Adresse.</p>
                        <p><strong>Gemini:</strong> Wenn du Gemini-Feedback aktivierst, sendet dein Browser beim Anfordern von Feedback deine Antwort, die Musterantwort und die Anmerkung sowie deinen API-Key zur Authentifizierung an Google. Dabei fallen ebenfalls technische Verbindungsdaten an. Die weitere Verarbeitung durch Google richtet sich nach den Bedingungen und Datenschutzhinweisen von Google.</p>
                        <p><strong>Hosting und Schriftarten:</strong> Die App wird über GitHub Pages bereitgestellt. Dabei erhält GitHub technische Verbindungsdaten wie deine IP-Adresse. Die Schriftarten werden zusammen mit der App ausgeliefert; dafür wird keine Verbindung zu Google Fonts hergestellt.</p>
                    </section>
                </div>
            </details>
        </aside>
        <Dialog.Root open={resumeOpen} onOpenChange={open => { if (open) setResumeOpen(true) }}><Dialog.Portal><Dialog.Overlay className="dialog-overlay" /><Dialog.Content className="dialog-content" onEscapeKeyDown={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}><div className="dialog-icon"><BookOpen size={22} /></div><Dialog.Title>Willkommen zurück!</Dialog.Title><Dialog.Description>Du hast eine gespeicherte Lerneinheit. Möchtest du dort weitermachen, wo du aufgehört hast?</Dialog.Description><div className="dialog-actions"><Button variant="outline" onClick={() => { setResumeOpen(false); try { localStorage.removeItem(SESSION_KEY) } catch { setStorageError(true) } }}>Neu starten</Button><Button onClick={() => { if (saved) setSession(saved); setResumeOpen(false) }}>Fortsetzen <ArrowRight size={16} /></Button></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    </div>
}