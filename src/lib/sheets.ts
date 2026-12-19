export type Question = { question: string; answer: string; comment: string; category: string }
type GvizCell = { v?: unknown; f?: string } | null
type GvizResponse = { status: string; errors?: { detailed_message?: string; message?: string }[]; table?: { cols: { label?: string }[]; rows: { c: GvizCell[] }[] } }

export function parseSheetUrl(value: string) {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Bitte gib einen gültigen Google-Sheets-Link ein.') }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') throw new Error('Bitte verwende einen Link zu Google Sheets.')
  const id = url.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)?.[1]
  if (!id) throw new Error('In diesem Link wurde keine Tabellen-ID gefunden.')
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
  const gid = hash.get('gid') ?? url.searchParams.get('gid')
  if (gid !== null && !/^\d+$/.test(gid)) throw new Error('Die Tabellenblatt-ID im Link ist ungültig.')
  return { id, gid }
}

function text(cell: GvizCell | undefined) { return String(cell?.f ?? cell?.v ?? '').trim() }

export function loadSheet(value: string): Promise<Question[]> {
  const { id, gid } = parseSheetUrl(value)
  return new Promise((resolve, reject) => {
    const callback = `__lernraum_gviz_${Date.now()}_${Math.random().toString(36).slice(2)}`
    const callbacks = window as unknown as Record<string, unknown>
    const script = document.createElement('script')
    const cleanup = () => { clearTimeout(timer); script.remove(); delete callbacks[callback] }
    const fail = (message: string) => { cleanup(); reject(new Error(message)) }
    const timer = window.setTimeout(() => fail('Die Tabelle konnte nicht geladen werden. Prüfe den Link und die Freigabe und versuche es erneut.'), 15000)
    callbacks[callback] = (result: GvizResponse) => {
      cleanup()
      if (result.status !== 'ok' || !result.table) { reject(new Error(result.errors?.[0]?.detailed_message || 'Die Tabelle konnte nicht gelesen werden. Prüfe den Link und die Freigabe.')); return }
      const { cols, rows } = result.table
      const labels = cols.map(col => (col.label ?? '').trim().toLocaleLowerCase('de'))
      const required = ['Frage', 'Antwort']
      const missing = required.filter(name => !labels.includes(name.toLocaleLowerCase('de')))
      if (missing.length) { reject(new Error(`Folgende Pflichtspalten fehlen in der ersten Zeile: ${missing.join(', ')}.`)); return }
      const hasChapterColumn = labels.includes('kapitel')
      const questions = rows.map(row => {
        const cells = Object.fromEntries(labels.map((label, index) => [label, row.c[index]]))
        return { question: text(cells.frage), answer: text(cells.antwort), comment: text(cells.anmerkung), category: hasChapterColumn ? text(cells.kapitel) || 'Sonstiges' : '' }
      }).filter(row => row.question && row.answer)
      if (!questions.length) { reject(new Error('Keine gültigen Fragen gefunden. Jede Frage benötigt eine Frage und eine Antwort.')); return }
      resolve(questions)
    }
    const params = new URLSearchParams({ tqx: `responseHandler:${callback}`, headers: '1' })
    if (gid !== null) params.set('gid', gid)
    script.src = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?${params}`
    script.onerror = () => fail('Die Tabelle konnte nicht geladen werden. Ist sie für alle mit dem Link freigegeben?')
    document.head.appendChild(script)
  })
}