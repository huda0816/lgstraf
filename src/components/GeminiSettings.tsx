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
  return <div className="gemini-settings">
    <div className="gemini-settings-heading"><div><strong>Gemini-Feedback</strong><p>Optionales Feedback für schriftliche Antworten</p></div><button type="button" role="switch" aria-checked={enabled} aria-label="Gemini-Feedback aktivieren" className="gemini-switch" onClick={() => onEnabledChange(!enabled)}><span /></button></div>
    {enabled && <div className="gemini-settings-content"><label className="setting-label" htmlFor="gemini-key">Gemini API-Key</label><div className="gemini-key-row"><input id="gemini-key" className="gemini-key" type="password" autoComplete="off" value={apiKey} onChange={event => onApiKeyChange(event.target.value)} placeholder="API-Key eingeben" /><button type="button" className="gemini-delete-key" onClick={onDeleteKey}>Key löschen</button></div>{storageError && <p className="error-text" role="alert">{storageError}</p>}<p>Beim Aufdecken werden deine Antwort, die Musterantwort und die Anmerkung an Google gesendet. Es können Kosten entstehen.</p><p>Der Key wird unverschlüsselt im Local Storage dieses Browsers gespeichert und ist für Seitenskripte und Browser-Erweiterungen zugänglich. Verwende einen eingeschränkten Key und keinen gemeinsam genutzten Browser.</p><p>Weitere Informationen in der <a className="privacy-link" href="#datenschutz" onClick={onOpenPrivacy}>Datenschutzerklärung</a>.</p></div>}
  </div>
}