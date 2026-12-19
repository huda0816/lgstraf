import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

type GeminiSettingsProps = {
  enabled: boolean
  apiKey: string
  storageError: string
  onEnabledChange: (enabled: boolean) => void
  onApiKeyChange: (key: string) => void
  onDeleteKey: () => void
  onOpenPrivacy: () => void
}

export function GeminiSettings({ enabled, apiKey, storageError, onEnabledChange, onApiKeyChange, onDeleteKey, onOpenPrivacy }: GeminiSettingsProps) {
  return <div className="mt-5.5 rounded-panel border border-panel-border bg-panel-bg p-3.75">
    <div className="flex items-center justify-between gap-3"><div><strong className="type-label text-label-ink">Gemini-AI-Feedback</strong><p className="mt-1 type-caption leading-note text-gemini-muted">Optionales Feedback für schriftliche Antworten</p></div><button type="button" role="switch" aria-checked={enabled} aria-label="Gemini-AI-Feedback aktivieren" className="group h-5.5 w-9.5 shrink-0 rounded-full border-0 bg-switch-off p-0.5 transition aria-checked:bg-switch-on" onClick={() => onEnabledChange(!enabled)}><span className="block h-4.5 w-4.5 rounded-full bg-white shadow-switch transition-transform group-aria-checked:translate-x-4" /></button></div>
    {enabled &&
      <div className="mt-3.75"><label className="mb-2.25 block type-label font-bold text-label-ink" htmlFor="gemini-key">Gemini API-Key</label><div className="flex items-stretch gap-2"><Input id="gemini-key" className="min-w-0 flex-1" type="password" autoComplete="off" value={apiKey} onChange={event => onApiKeyChange(event.target.value)} placeholder="API-Key eingeben" /><Button type="button" variant="outline" className="shrink-0 px-3 !type-caption" onClick={onDeleteKey}>Key löschen</Button></div>{storageError && <p className="mt-2 type-caption text-error-ink" role="alert">{storageError}</p>}<p className="mt-2 type-caption leading-note text-gemini-muted">Alle Informationen zum Gemini-API-Key findest du in der <a className="text-link underline underline-offset-2" href="#datenschutz" onClick={onOpenPrivacy}>Datenschutzerklärung</a>.</p></div>}
  </div>
}