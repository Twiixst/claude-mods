import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { festBalkenSvg, schaetzBalkenSvg, schaetzeDauer, uhrBreite, uhrHoehe, uhrSvg, ungefaehr } from './uhr'
import type { CodexLimit, CodexModell, CodexWahl, Eintrag, Lauf, Limit, LimitWert, Modell, RechenEintrag, Rechenlauf } from '../types'

// Prüfer (früher „Antigravity“): liest die Dateien, die gemini-frage.js,
// codex-frage.js und lauf.js schreiben. Nur lokale Dateien. Gemini wird nur
// gefragt, wenn man „Jetzt abfragen“ drückt (/usage, kein Modell); das
// Codex-Limit steht in Codex' eigenen Sitzungsdateien (kostet nichts).

// Ordner ~/.claude des jeweiligen Rechners (CLAUDE_CONFIG_DIR, sonst Benutzerordner), einmal ermittelt.
let CLAUDE_DIR = ''
async function claudeOrdner($: { env: { get: (n: string) => Promise<string | undefined> } }): Promise<string> {
  if (CLAUDE_DIR) return CLAUDE_DIR
  const eigen = await $.env.get('CLAUDE_CONFIG_DIR')
  const heim = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || ''
  // Ohne Benutzerordner (sollte nicht vorkommen) lieber nichts lesen als in „/.claude“ suchen.
  if (!eigen && !heim) return ''
  CLAUDE_DIR = (eigen || `${heim}/.claude`).replace(/\\/g, '/').replace(/\/+$/, '')
  return CLAUDE_DIR
}
let BASIS = ''
let CX = ''
let CX_LAEUFE = ''
let CX_VERLAUF = ''
let CX_LIMIT = ''
let CX_EINST = ''
let CX_SKRIPT = ''
let CX_MODELLE = ''
let LAEUFE = ''
let VERLAUF = ''
let RECHNEN = ''
let RECHENVERLAUF = ''
let LIMIT = ''
let EINSTELLUNGEN = ''
let SKRIPT = ''
let MODELLDATEI = ''
/** Setzt alle Pfade aus dem ~/.claude-Ordner dieses Rechners (vor jedem Dateizugriff aufrufen). */
async function pfade($: { env: { get: (n: string) => Promise<string | undefined> } }) {
  if (BASIS) return
  const c = await claudeOrdner($)
  if (!c) return
  const heim = ((await $.env.get('USERPROFILE')) || (await $.env.get('HOME')) || '').replace(/\\/g, '/').replace(/\/+$/, '')
  const codexHeim = ((await $.env.get('CODEX_HOME')) || `${heim}/.codex`).replace(/\\/g, '/').replace(/\/+$/, '')
  CX = `${c}/codex-frage`
  CX_LAEUFE = `${CX}/laeufe`
  CX_VERLAUF = `${CX}/verlauf.jsonl`
  CX_LIMIT = `${CX}/limit.json`
  CX_EINST = `${CX}/einstellungen.json`
  CX_SKRIPT = `${CX}/codex-frage.js`
  CX_MODELLE = `${codexHeim}/models_cache.json`
  const g = `${c}/gemini-frage`
  LAEUFE = `${g}/laeufe`
  VERLAUF = `${g}/verlauf.jsonl`
  RECHNEN = `${g}/rechenlaeufe`
  RECHENVERLAUF = `${g}/rechenverlauf.jsonl`
  LIMIT = `${g}/limit.json`
  EINSTELLUNGEN = `${g}/einstellungen.json`
  SKRIPT = `${g}/gemini-frage.js`
  MODELLDATEI = `${g}/modelle.json`
  BASIS = g
}
const GRUEN = '#3aa57a'
const CX_STANDARD: CodexWahl = {
  normal: { modell: 'gpt-6.2-sol', denken: 'high' },
  schnell: { modell: 'gpt-6.1-terra', denken: 'medium' },
  tief: { modell: 'gpt-6.3-astra', denken: 'high' },
}
const CX_ERSATZ: CodexModell[] = [
  { id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol', stufen: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gpt-6.1-terra', name: 'GPT-6.1-Terra', stufen: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'gpt-6.3-astra', name: 'GPT-6.3-Astra', stufen: ['low', 'medium', 'high', 'xhigh'] },
]
const STUFE_NAME: Record<string, string> = { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', xhigh: 'Sehr hoch', max: 'Maximal', ultra: 'Ultra' }
const PANE = 'pruefer'
const TITEL = 'Prüfer'
// Antigravity-Logo als Vektor (nach dem App-Symbol nachgezeichnet)
const LOGO_PFAD =
  'M110,378 C150,350 170,300 190,220 C210,140 230,108 258,108 C286,108 306,140 326,220 C346,300 366,350 406,378 C416,385 410,394 398,392 C360,388 340,362 316,322 C296,290 284,262 258,262 C232,262 220,290 200,322 C176,362 156,388 118,392 C106,394 100,385 110,378 Z'
function logoSvg(px: number) {
  const f = (id: string) => `<path d="${LOGO_PFAD}" fill="url(#${id})"/>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="96 96 324 324"><defs>` +
    `<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#3f8cff"/><stop offset="1" stop-color="#4a8ff5"/></linearGradient>` +
    `<radialGradient id="o" cx="300" cy="120" r="150" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff4b33"/><stop offset="0.35" stop-color="#f7952a" stop-opacity="0.95"/><stop offset="0.75" stop-color="#f7b52a" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="y" cx="215" cy="140" r="110" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e8c22e"/><stop offset="0.6" stop-color="#e8c22e" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="g" cx="175" cy="215" r="80" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#58b85e"/><stop offset="1" stop-color="#58b85e" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="p" cx="345" cy="250" r="60" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#9a7bd8" stop-opacity="0.8"/><stop offset="1" stop-color="#9a7bd8" stop-opacity="0"/></radialGradient>` +
    `</defs>${f('b')}${f('g')}${f('y')}${f('o')}${f('p')}</svg>`
  )
}
// ChatGPT-/Codex-Logo („Blüte“ aus sechs verschlungenen Gliedern), Umriss als Pfad, hier grün wie Codex.
const CX_LOGO_PFAD =
  'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z'
function codexLogoSvg(px: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24"><path d="${CX_LOGO_PFAD}" fill="#3aa57a"/></svg>`
}
function tokenText(n: number) {
  if (!n) return '0'
  if (n < 1000) return String(n)
  if (n < 1e6) return `${(n / 1000).toFixed(n < 1e4 ? 1 : 0).replace('.', ',')} Tsd.`
  return `${(n / 1e6).toFixed(1).replace('.', ',')} Mio.`
}

const BLAU = '#4f8df7'
const LILA = '#9b72f2'
const GELB = '#d9a12b'
const ROT = '#d9573a'
const SPUR = '#8a8a8540' // leerer Teil der Balken, hell und dunkel lesbar

const STANDARD = 'gemini-4-neon-high'
const STANDARD_SCHNELL = 'gemini-4-hydrogen-medium'
// Ersatz, falls die Liste aus "agy models" noch fehlt
const ERSATZ: Modell[] = ['neon', 'hydrogen'].flatMap(f =>
  ['xhigh', 'high', 'medium', 'low'].map(s => ({
    id: `gemini-4-${f}-${s}`,
    name: `Gemini 4 ${f[0]!.toUpperCase() + f.slice(1)} (${s === 'xhigh' ? 'XHigh' : s[0]!.toUpperCase() + s.slice(1)})`,
  })),
)
const STUFEN = ['low', 'medium', 'high', 'xhigh', 'max']
type Familie = { id: string; name: string; stufen: { stufe: string; id: string; name: string }[] }
function zerlege(id: string) {
  const x = id.match(/^(.*)-(low|medium|high|xhigh|max)$/)
  return x ? { familie: x[1]!, stufe: x[2]! } : { familie: id, stufe: '' }
}
function familien(liste: Modell[]): Familie[] {
  const map = new Map<string, Familie>()
  for (const m of liste) {
    const { familie, stufe } = zerlege(m.id)
    let f = map.get(familie)
    if (!f) {
      f = { id: familie, name: (stufe ? m.name.replace(/\s*\([^)]*\)\s*$/, '') : m.name) || familie, stufen: [] }
      map.set(familie, f)
    }
    const stufeName = (m.name.match(/\(([^)]*)\)\s*$/)?.[1] ?? stufe) || 'Standard'
    f.stufen.push({ stufe, id: m.id, name: stufe ? stufeName : 'Standard' })
  }
  const alle = [...map.values()]
  for (const f of alle) f.stufen.sort((a, b) => STUFEN.indexOf(b.stufe) - STUFEN.indexOf(a.stufe))
  const vorne = (f: Familie) => (f.id === 'gemini-4-neon' ? 0 : f.id === 'gemini-4-hydrogen' ? 1 : 2)
  return alle.sort((a, b) => vorne(a) - vorne(b))
}

const laeufe = atom({ plugin: 'pruefer', key: 'laeufe' } as const, [] as Lauf[])
const verlauf = atom({ plugin: 'pruefer', key: 'verlauf' } as const, [] as Eintrag[])
const rechnen = atom({ plugin: 'pruefer', key: 'rechnen' } as const, [] as Rechenlauf[])
const rechenVerlauf = atom({ plugin: 'pruefer', key: 'rechenVerlauf' } as const, [] as RechenEintrag[])
const limit = atom({ plugin: 'pruefer', key: 'limit' } as const, null as Limit | null)
const limitHolt = atom({ plugin: 'pruefer', key: 'limitHolt' } as const, false)
const modell = atom({ plugin: 'pruefer', key: 'modell' } as const, STANDARD)
const schnell = atom({ plugin: 'pruefer', key: 'schnell' } as const, STANDARD_SCHNELL)
const modelle = atom({ plugin: 'pruefer', key: 'modelle' } as const, [] as Modell[])
const jetzt = atom({ plugin: 'pruefer', key: 'jetzt' } as const, 0)
const cLaeufe = atom({ plugin: 'pruefer', key: 'codexLaeufe' } as const, [] as Lauf[])
const cVerlauf = atom({ plugin: 'pruefer', key: 'codexVerlauf' } as const, [] as Eintrag[])
const cLimit = atom({ plugin: 'pruefer', key: 'codexLimit' } as const, null as CodexLimit | null)
const cWahl = atom({ plugin: 'pruefer', key: 'codexWahl' } as const, CX_STANDARD)
const cModelle = atom({ plugin: 'pruefer', key: 'codexModelle' } as const, [] as CodexModell[])

// ---------- Hilfen ----------
const zwei = (n: number) => String(n).padStart(2, '0')
function dauer(sek: number) {
  sek = Math.max(0, Math.round(sek))
  return sek >= 3600
    ? `${Math.floor(sek / 3600)}:${zwei(Math.floor((sek % 3600) / 60))}:${zwei(sek % 60)}`
    : `${Math.floor(sek / 60)}:${zwei(sek % 60)}`
}
function modellName(id: string) {
  return id
    .replace(/^gemini-[\d.]+-/, '')
    .replace(/-/g, ' ')
    .replace(/\bxhigh\b/i, 'XHigh')
    .replace(/\b\w/g, c => c.toUpperCase())
}
function uhrzeit(ms: number) {
  const d = new Date(ms)
  return `${zwei(d.getHours())}:${zwei(d.getMinutes())}`
}
function tagStart(ms: number) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
function bisWann(neu: number | null | undefined, nun: number) {
  if (!neu) return ''
  const min = Math.round((neu - nun) / 60000)
  if (min <= 0) return 'wieder voll'
  if (min < 60) return `voll in ${min} Min.`
  const h = Math.floor(min / 60)
  if (h < 24) return `voll in ${h} Std. ${min % 60} Min.`
  return `voll in ${Math.floor(h / 24)} T. ${h % 24} Std.`
}
function dateiLink(p: string) {
  return 'file:///' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:')
}
const STILL_MS = 45000 // ohne Lebenszeichen gilt ein Lauf als abgebrochen

// ---------- Dateien lesen ----------
async function leseJson<T>($: any, pfad: string): Promise<T | null> {
  try {
    return JSON.parse(await $.fs.read(pfad)) as T
  } catch {
    return null
  }
}
async function leseOrdner<T extends { start: number }>($: any, ordner: string): Promise<T[]> {
  const liste: T[] = []
  try {
    for (const d of await $.fs.list(ordner)) {
      if (!d.name.endsWith('.json')) continue
      const x = await leseJson<T>($, `${ordner}/${d.name}`)
      if (x) liste.push(x)
    }
  } catch {}
  return liste.sort((a, b) => a.start - b.start)
}
const groessen: Record<string, number> = {}
async function leseZeilen<T>($: any, pfad: string): Promise<{ neu: boolean; erstes: boolean; liste: T[] } | null> {
  try {
    const st = await $.fs.stat(pfad)
    const vorher = groessen[pfad]
    if (st.size === vorher) return null
    groessen[pfad] = st.size
    const text: string = await $.fs.read(pfad)
    const liste = text
      .split('\n')
      .filter(z => z.trim())
      .map(z => {
        try {
          return JSON.parse(z) as T
        } catch {
          return null
        }
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .slice(-60) as T[]
    return { neu: true, erstes: vorher === undefined, liste }
  } catch {
    return null
  }
}
let limitZeit = -1
let cLimitZeit = -1

// Codex-Modelle aus der Liste der Codex-App (nur sichtbare), sonst Ersatz.
async function ladeCodexModelle($: any) {
  const j = await leseJson<any>($, CX_MODELLE)
  const roh: any[] = Array.isArray(j) ? j : j?.models ?? j?.data ?? []
  const liste: CodexModell[] = roh
    .filter(m => m && (m.slug || m.id) && m.visibility !== 'hide')
    .map(m => ({
      id: String(m.slug || m.id),
      name: String(m.display_name || m.slug || m.id),
      stufen: (m.supported_reasoning_levels || [])
        .map((r: any) => String(r?.effort ?? r))
        .filter((s: string) => ['low', 'medium', 'high', 'xhigh'].includes(s)),
    }))
  await update($, cModelle, () => (liste.length ? liste : CX_ERSATZ))
}
async function ladeCodexWahl($: any) {
  const w = await leseJson<Partial<CodexWahl>>($, CX_EINST)
  if (!w) return
  await update($, cWahl, () => ({
    normal: { ...CX_STANDARD.normal, ...(w.normal || {}) },
    schnell: { ...CX_STANDARD.schnell, ...(w.schnell || {}) },
    tief: { ...CX_STANDARD.tief, ...(w.tief || {}) },
  }))
}

async function ladeAlles($: any) {
  const nun = await $.clock.now()

  const g = await leseOrdner<Lauf>($, LAEUFE)
  if (JSON.stringify(await read($, laeufe)) !== JSON.stringify(g)) await update($, laeufe, () => g)
  const r = await leseOrdner<Rechenlauf>($, RECHNEN)
  if (JSON.stringify(await read($, rechnen)) !== JSON.stringify(r)) await update($, rechnen, () => r)

  const v = await leseZeilen<Eintrag>($, VERLAUF)
  if (v) {
    await update($, verlauf, () => v.liste)
    const x = v.liste[v.liste.length - 1]
    if (!v.erstes && x && nun - x.ende < 60000)
      $.ui.toast(
        x.ergebnis === 'fertig' ? `Antigravity fertig nach ${dauer(x.dauer)} · ${x.titel}` : `Antigravity ${x.ergebnis}: ${x.grund || x.titel}`,
      )
  }
  const rv = await leseZeilen<RechenEintrag>($, RECHENVERLAUF)
  if (rv) {
    await update($, rechenVerlauf, () => rv.liste)
    const x = rv.liste[rv.liste.length - 1]
    if (!rv.erstes && x && nun - x.ende < 60000)
      $.ui.toast(
        x.ergebnis === 'fertig'
          ? `Lauf fertig nach ${dauer(x.dauer)} · ${x.titel}${x.warnungen ? ` · ${x.warnungen} Warnungen` : ''}`
          : `Lauf ${x.ergebnis}: ${x.titel}`,
      )
  }

  try {
    const st = await $.fs.stat(LIMIT)
    if (st.mtimeMs !== limitZeit) {
      limitZeit = st.mtimeMs
      const l = await leseJson<Limit>($, LIMIT)
      if (l) await update($, limit, () => l)
    }
  } catch {}

  // ----- Codex -----
  const c = await leseOrdner<Lauf>($, CX_LAEUFE)
  if (JSON.stringify(await read($, cLaeufe)) !== JSON.stringify(c)) await update($, cLaeufe, () => c)
  const cv = await leseZeilen<Eintrag>($, CX_VERLAUF)
  if (cv) {
    await update($, cVerlauf, () => cv.liste)
    const x = cv.liste[cv.liste.length - 1]
    if (!cv.erstes && x && nun - x.ende < 60000)
      $.ui.toast(x.ergebnis === 'fertig' ? `Codex fertig nach ${dauer(x.dauer)} · ${x.titel}` : `Codex ${x.ergebnis}: ${x.grund || x.titel}`)
  }
  try {
    const st = await $.fs.stat(CX_LIMIT)
    if (st.mtimeMs !== cLimitZeit) {
      cLimitZeit = st.mtimeMs
      const l = await leseJson<CodexLimit>($, CX_LIMIT)
      if (l) await update($, cLimit, () => l)
    }
  } catch {}

  // Die Uhren laufen in der Grafik selbst weiter. Neu gezeichnet wird nur, wenn
  // sich etwas ändert, und höchstens alle 15 s zur Kontrolle (Lebenszeichen).
  const aktiv = g.length > 0 || r.length > 0 || c.length > 0
  if (aktiv && nun - (await read($, jetzt)) >= 15000) await update($, jetzt, () => nun)
  return aktiv
}

async function holeLimitJetzt($: any) {
  if (await read($, limitHolt)) return
  await update($, limitHolt, () => true)
  try {
    const r = await $.process.run(['node', SKRIPT, '--nur-limit'], { timeoutMs: 90000 })
    if (r.exitCode !== 0) $.ui.toast('Gemini-Limit nicht abrufbar')
  } catch {
    $.ui.toast('Gemini-Limit nicht abrufbar')
  }
  try {
    await $.process.run(['node', CX_SKRIPT, '--nur-limit'], { timeoutMs: 30000 })
  } catch {}
  await update($, limitHolt, () => false)
  await ladeAlles($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await pfade($)
    await update($, limitHolt, () => false)
    await $.command.register({ name: 'pruefer', description: 'Prüfer öffnen: Gemini und Codex – Stand, Limit, Modell, Verlauf, Rechenläufe' })
    const einst = await leseJson<{ modell?: string; schnell?: string }>($, EINSTELLUNGEN)
    if (einst?.modell) await update($, modell, () => einst.modell!)
    if (einst?.schnell) await update($, schnell, () => einst.schnell!)
    await ladeCodexWahl($)
    await ladeCodexModelle($)
    await ladeAlles($)
    // Modell-Liste: aus der Datei, höchstens einmal am Tag frisch aus "agy models" (kostet kein Kontingent)
    const datei = await leseJson<{ zeit: number; liste: Modell[] }>($, MODELLDATEI)
    if (datei?.liste?.length) await update($, modelle, () => datei.liste)
    if (!datei || (await $.clock.now()) - datei.zeit > 24 * 3600 * 1000) {
      void (async () => {
        try {
          await $.process.run(['node', SKRIPT, '--modelle'], { timeoutMs: 90000 })
          const neu = await leseJson<{ zeit: number; liste: Modell[] }>($, MODELLDATEI)
          if (neu?.liste?.length) await update($, modelle, () => neu.liste)
        } catch {}
      })()
    }
    // Takt: alle 2 s, wenn etwas läuft, sonst alle 15 s. Nur lokale Dateien.
    let warten = 0
    let aktiv = false
    $.clock.every(2000, async () => {
      warten -= 2000
      if (!aktiv && warten > 0) return
      warten = 15000
      aktiv = await ladeAlles($)
    })
    return next(e)
  })

  on('command.run', { command: 'pruefer' }, async $ => {
    await pfade($)
    await ladeAlles($)
    await $.ui.open({ id: PANE, title: TITEL })
    return { text: 'Prüfer geöffnet.' }
  })

  // Knopf „Prüfer“ in der Detailansicht der Mod „verbrauch“: öffnet dieses
  // Fenster direkt, ohne Befehl im Chat.
  on('ui.press', { plugin: 'verbrauch', element: 'verbrauch-pruefer' }, async ($, e, next) => {
    await pfade($)
    await ladeAlles($)
    await $.ui.open({ id: PANE, title: TITEL })
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    await pfade($)
    const ui = $.ui.resolve(e)
    const { Box, Text, Button, Select, Link } = ui
    // Desktop: Logo als SVG; das Terminal hat kein Svg und zeigt den Stern.
    const Svg = e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : null
    // Logo dessen, was gerade arbeitet (Gemini/Antigravity oder Codex); in Ruhe beide nebeneinander.
    const cArbeitet = (await read($, cLaeufe)).length > 0
    const gArbeitet = (await read($, laeufe)).length > 0
    const logo = (gross: boolean) => {
      const px = gross ? 34 : 18
      if (!Svg) return <Text color={cArbeitet && !gArbeitet ? GRUEN : LILA}>{cArbeitet && !gArbeitet ? '◎' : '✦'}</Text>
      const ag = <Svg key={gross ? 'ag-gross' : 'ag-klein'} source={logoSvg(px)} width={px} height={px} alt="Antigravity" />
      const cx = <Svg key={gross ? 'cx-gross' : 'cx-klein'} source={codexLogoSvg(px)} width={px} height={px} alt="Codex" />
      if (gArbeitet && !cArbeitet) return ag
      if (cArbeitet && !gArbeitet) return cx
      return (
        <Box flexDirection="row" alignItems="center" gap="xs">
          {ag}
          {cx}
        </Box>
      )
    }
    const g = await read($, laeufe)
    const r = await read($, rechnen)
    const v = await read($, verlauf)
    const rv = await read($, rechenVerlauf)
    const lim = await read($, limit)
    const holt = await read($, limitHolt)
    const wahl = await read($, modell)
    const wahlSchnell = await read($, schnell)
    const liste = await read($, modelle)
    const c = await read($, cLaeufe)
    const cv = await read($, cVerlauf)
    const clim = await read($, cLimit)
    const cwahl = await read($, cWahl)
    const cmodelle = await read($, cModelle)
    const nun = await $.clock.now()
    const heuteC = cv.filter(x => x.ende >= tagStart(nun)).reverse()
    const heute = v.filter(x => x.ende >= tagStart(nun)).reverse()
    const heuteR = rv.filter(x => x.ende >= tagStart(nun)).reverse()
    const minHeute = Math.round(heute.reduce((s, x) => s + x.dauer, 0) / 60)
    const tokHeute = heute.reduce((s, x) => s + (x.tokens || 0), 0) + g.reduce((s, x) => s + (x.tokens || 0), 0)
    const nameVon = (id: string) => liste.find(m => m.id === id)?.name ?? modellName(id)

    const karte = (key: string, rand: string, ...kinder: any[]) => (
      <Box key={key} flexDirection="column" gap="sm" padding="md" borderStyle="round" borderColor={rand}>
        {kinder}
      </Box>
    )
    const kopf = (t: string, rechts?: any) => (
      <Box flexDirection="row" alignItems="center">
        <Text size="caption" weight="semibold" dimColor>
          {t.toUpperCase()}
        </Text>
        <Box flexGrow={1} />
        {rechts}
      </Box>
    )
    const farbeRest = (n: number, grund = BLAU) => (n < 15 ? ROT : n < 35 ? GELB : grund)

    // Eigene Grafiken (Desktop): laufende Uhr, Schätz-Balken, fester Balken.
    // Das Terminal bekommt Text.
    const breite = Math.max(140, Math.min(760, (e.props.bodyColumns ?? 40) * 8 - 56))
    const uhr = (startMs: number, farbe: string, groesse = 18) => {
      const sek = (nun - startMs) / 1000
      return Svg ? (
        <Svg source={uhrSvg(sek, { farbe, groesse })} width={uhrBreite(sek, groesse)} height={uhrHoehe(groesse)} alt={dauer(sek)} />
      ) : (
        <Text tabular color={farbe}>
          {dauer(sek)}
        </Text>
      )
    }
    const laufBalken = (sek: number, schaetzung: number | null, farbe: string) =>
      Svg ? <Svg source={schaetzBalkenSvg(breite, sek, schaetzung, farbe, SPUR)} width={breite} height={6} alt="läuft" /> : null
    const festBalken = (anteil: number, farbe: string, w: number) =>
      Svg ? <Svg source={festBalkenSvg(w, anteil, farbe, SPUR)} width={w} height={6} alt={`${Math.round(anteil * 100)} %`} /> : null
    // Grobe Zeitschätzung: Median der letzten fertigen Aufrufe mit demselben Modell, sonst aller
    const fertige = v.filter(x => x.ergebnis === 'fertig')
    const schaetzung = (modellId: string) =>
      schaetzeDauer(fertige.filter(x => x.modell === modellId).map(x => x.dauer)) ?? schaetzeDauer(fertige.map(x => x.dauer))

    const nichts = g.length === 0 && r.length === 0 && c.length === 0
    const cxName = (id: string) => cmodelle.find(m => id.startsWith(m.id))?.name ?? id
    const cxText = (w?: LimitWert) => (w ? `${w.rest} %` : '–')

    // ----- Klein (minimiertes Fenster): nur das Wichtigste auf einen Blick -----
    if (e.props.placement === 'widget') {
      const erster = g[0]
      const codex = c[0]
      const lauf = r[0]
      const wer = erster ? 'Gemini arbeitet' : codex ? 'Codex arbeitet' : lauf ? 'Lauf aktiv' : 'Prüfer ruhen'
      const startL = (erster ?? codex ?? lauf)?.start
      return (
        <Box flexDirection="column" gap="xs" padding="sm">
          <Box flexDirection="row" alignItems="center" gap="sm">
            {logo(false)}
            <Text weight="semibold">{wer}</Text>
            <Box flexGrow={1} />
            {startL ? uhr(startL, codex && !erster ? GRUEN : BLAU, 14) : null}
          </Box>
          <Text size="footnote" dimColor tabular>
            Gemini 5 Std. {lim?.fuenfStunden ? `${lim.fuenfStunden.rest} %` : '–'} · Woche {lim?.woche ? `${lim.woche.rest} %` : '–'}
          </Text>
          <Text size="footnote" dimColor tabular>
            Codex 5 Std. {cxText(clim?.fuenfStunden ?? undefined)} · Woche {cxText(clim?.woche ?? undefined)}
          </Text>
        </Box>
      )
    }

    // ----- Kopfzeile -----
    const status = (
      <Box key="status" flexDirection="row" alignItems="center" gap="sm" paddingX="xs">
        {logo(true)}
        <Box flexDirection="column">
          <Text size="heading" weight="semibold">
            {nichts
              ? 'Prüfer ruhen'
              : [
                  g.length && `Gemini arbeitet`,
                  c.length && `Codex arbeitet`,
                  r.length && `${r.length} Lauf${r.length > 1 ? 'e' : ''} aktiv`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </Text>
          <Text size="footnote" dimColor>
            Heute Gemini {heute.length} · Codex {heuteC.length} Aufrufe · {minHeute} Min. Gemini · {tokenText(tokHeute)} Tokens · {heuteR.length} Rechenläufe
          </Text>
        </Box>
      </Box>
    )

    // ----- Gemini läuft -----
    const geminiKarten = g.map(l => {
      const still = nun - l.lebt > STILL_MS
      const sek = (nun - l.start) / 1000
      const sch = schaetzung(l.modell)
      const schText = sch ? (sek <= sch ? `geschätzt ${ungefaehr(sch)}` : `länger als geschätzt (${ungefaehr(sch)})`) : 'noch keine Schätzung'
      return karte(
        'g-' + l.id,
        still ? 'warning' : BLAU,
        <Box flexDirection="row" alignItems="center" gap="sm">
          <Text color={still ? 'warning' : LILA}>{still ? '◌' : '✦'}</Text>
          <Text weight="semibold">{still ? 'Reagiert nicht' : nameVon(l.modell)}</Text>
          <Box flexGrow={1} />
          {uhr(l.start, BLAU)}
        </Box>,
        <Text weight="medium">{l.titel}</Text>,
        laufBalken(sek, sch, BLAU),
        <Text size="footnote" dimColor>
          {l.schritt} · {schText} · {tokenText(l.tokens)} Tokens
        </Text>,
        still ? <Text color="warning">Seit {dauer((nun - l.lebt) / 1000)} kein Lebenszeichen, wahrscheinlich abgebrochen.</Text> : null,
      )
    })

    // ----- Codex läuft -----
    const fertigeC = cv.filter(x => x.ergebnis === 'fertig')
    const codexKarten = c.map(l => {
      const still = nun - l.lebt > STILL_MS
      const sek = (nun - l.start) / 1000
      const sch = schaetzeDauer(fertigeC.filter(x => x.modell === l.modell).map(x => x.dauer)) ?? schaetzeDauer(fertigeC.map(x => x.dauer))
      const schText = sch ? (sek <= sch ? `geschätzt ${ungefaehr(sch)}` : `länger als geschätzt (${ungefaehr(sch)})`) : 'noch keine Schätzung'
      return karte(
        'c-' + l.id,
        still ? 'warning' : GRUEN,
        <Box flexDirection="row" alignItems="center" gap="sm">
          {still || !Svg ? <Text color={still ? 'warning' : GRUEN}>{still ? '◌' : '◎'}</Text> : <Svg source={codexLogoSvg(18)} width={18} height={18} alt="Codex" />}
          <Text weight="semibold">{still ? 'Reagiert nicht' : `Codex · ${l.modell}`}</Text>
          <Box flexGrow={1} />
          {uhr(l.start, GRUEN)}
        </Box>,
        <Text weight="medium">{l.titel}</Text>,
        laufBalken(sek, sch, GRUEN),
        <Text size="footnote" dimColor>
          {l.schritt} · {schText}
        </Text>,
        still ? <Text color="warning">Seit {dauer((nun - l.lebt) / 1000)} kein Lebenszeichen, wahrscheinlich abgebrochen.</Text> : null,
      )
    })

    // ----- Rechenläufe -----
    const rechenKarten = r.map(l => {
      const still = nun - l.lebt > STILL_MS
      const min = (nun - l.start) / 60000
      const f = l.fortschritt
      const farbeL = l.warnungen ? ROT : BLAU
      const balkenL = f ? festBalken(f.n / f.von, farbeL, breite) : laufBalken((nun - l.start) / 1000, l.dauerSchaetzung ? l.dauerSchaetzung * 60 : null, farbeL)
      const text = f
        ? `${f.n} von ${f.von}`
        : l.dauerSchaetzung
          ? `Minute ${Math.floor(min)} von ~${l.dauerSchaetzung}`
          : `Minute ${Math.floor(min)}`
      return karte(
        'r-' + l.id,
        still ? 'warning' : l.warnungen ? 'error' : BLAU,
        <Box flexDirection="row" alignItems="center" gap="sm">
          <Text color={still ? 'warning' : BLAU}>{still ? '◌' : '▶'}</Text>
          <Text weight="semibold">{l.titel}</Text>
          <Box flexGrow={1} />
          {uhr(l.start, BLAU)}
        </Box>,
        balkenL,
        <Text size="footnote" dimColor>
          {text} · {l.schritt}
        </Text>,
        l.warnungen ? (
          <Text color="error">
            {l.warnungen} Warnung{l.warnungen > 1 ? 'en' : ''}: {l.letzteWarnung}
          </Text>
        ) : (
          <Text size="footnote" color={BLAU}>
            keine Warnung
          </Text>
        ),
        still ? <Text color="warning">Seit {dauer((nun - l.lebt) / 1000)} kein Lebenszeichen.</Text> : null,
      )
    })

    // ----- Limit -----
    // Eine Spalte: Name links, Prozent rechts, Balken, darunter wann es wieder voll ist.
    const spaltenW = Math.max(60, Math.floor((breite - 24) / 2))
    // grund: Farbe bei genug Limit (Gemini blau, Codex grün); knapp wird es gelb bzw. rot.
    const spalte = (name: string, w: LimitWert | undefined, grund: string) => (
      <Box flexDirection="column" gap="xs" flexGrow={1} flexShrink={1}>
        <Box flexDirection="row" alignItems="center">
          <Text>{name}</Text>
          <Box flexGrow={1} />
          <Text size="heading" weight="bold" tabular color={w ? farbeRest(w.rest, grund) : 'inactive'}>
            {w ? `${w.rest} %` : '–'}
          </Text>
        </Box>
        {Svg ? (
          festBalken(w ? w.rest / 100 : 0, w ? farbeRest(w.rest, grund) : SPUR, spaltenW)
        ) : null}
        <Text size="footnote" dimColor>
          {w ? (w.neu ? bisWann(w.neu, nun) : 'noch nicht benutzt') : ''}
        </Text>
      </Box>
    )
    const gruppe = (titel: string, fuenf?: LimitWert, woche?: LimitWert, grund = BLAU, bild?: string) => (
      <Box flexDirection="column" gap="xs">
        <Box flexDirection="row" alignItems="center" gap="xs">
          {Svg && bild ? <Svg source={bild} width={16} height={16} alt="" /> : null}
          <Text weight="semibold">{titel}</Text>
        </Box>
        <Box flexDirection="row" gap="lg">
          {spalte('5 Stunden', fuenf, grund)}
          {spalte('Woche', woche, grund)}
        </Box>
      </Box>
    )
    // Codex: ist das Fenster seit dem letzten Lesen abgelaufen, ist es wieder voll.
    const cxFrisch = (w?: LimitWert | null): LimitWert | undefined => (w ? (w.neu && w.neu < nun ? { rest: 100, neu: null } : w) : undefined)
    const limitKarte = karte(
      'limit',
      'subtle',
      kopf('Limit übrig'),
      gruppe('Gemini', lim?.fuenfStunden, lim?.woche, BLAU, logoSvg(16)),
      gruppe('Claude & GPT in Antigravity', lim?.andere?.fuenfStunden, lim?.andere?.woche, BLAU),
      gruppe('Codex (ChatGPT)', cxFrisch(clim?.fuenfStunden), cxFrisch(clim?.woche), GRUEN, codexLogoSvg(16)),
      <Box flexDirection="row" alignItems="center" gap="sm">
        <Text size="footnote" dimColor>
          {lim ? `Gemini Stand ${uhrzeit(lim.zeit)} Uhr` : 'Gemini noch nicht abgefragt'}
          {clim ? ` · Codex Stand ${uhrzeit(clim.zeit)} Uhr` : ''}
        </Text>
        <Box flexGrow={1} />
        <Button key="limit-holen" label={holt ? 'Fragt ab …' : 'Jetzt abfragen'} onPress={() => void holeLimitJetzt($)} />
      </Box>,
    )

    // ----- Modell -----
    const fams = familien(liste.length ? liste : ERSATZ)
    const speichern = async (zweck: 'modell' | 'schnell', id: string) => {
      if (zweck === 'modell') await update($, modell, () => id)
      else await update($, schnell, () => id)
      const neu = { modell: await read($, modell), schnell: await read($, schnell) }
      try {
        await $.fs.write(EINSTELLUNGEN, JSON.stringify(neu) + '\n')
      } catch {
        $.ui.toast('Konnte die Wahl nicht speichern. Erst „Richte mir den Prüfer ein“ sagen.')
        return
      }
      const m = (liste.length ? liste : ERSATZ).find(x => x.id === id)
      $.ui.toast(`${zweck === 'modell' ? 'Normale Fragen' : 'Schnelle Nachfragen'}: ${m?.name ?? id}`)
    }
    const waehler = (zweck: 'modell' | 'schnell', titel: string, id: string) => {
      const { familie, stufe } = zerlege(id)
      const f = fams.find(x => x.id === familie) ?? fams.find(x => x.stufen.some(s => s.id === id))
      return (
        <Box key={'w-' + zweck} flexDirection="column" gap="xs" flexGrow={1} minWidth={26}>
          <Text size="footnote" weight="medium">
            {titel}
          </Text>
          <Select
            key={'fam-' + zweck}
            label="Modell"
            options={fams.map(x => ({ value: x.id, label: x.name }))}
            value={f?.id ?? familie}
            onSelect={wert => {
              const neuF = fams.find(x => x.id === wert)
              if (!neuF) return
              // gleiche Stufe behalten, sonst High, sonst die erste
              const s = neuF.stufen.find(x => x.stufe === stufe) ?? neuF.stufen.find(x => x.stufe === 'high') ?? neuF.stufen[0]
              if (s) void speichern(zweck, s.id)
            }}
          />
          {f && f.stufen.length > 1 ? (
            <Select
              key={'stufe-' + zweck}
              label="Denkstufe"
              options={f.stufen.map(s => ({ value: s.id, label: s.name }))}
              value={id}
              onSelect={wert => void speichern(zweck, wert)}
            />
          ) : (
            <Text size="footnote" dimColor>
              eine Stufe
            </Text>
          )}
        </Box>
      )
    }
    const breit = (e.props.bodyColumns ?? 40) >= 72
    const modellKarte = karte(
      'modell',
      'subtle',
      kopf('Modell Gemini'),
      <Box flexDirection={breit ? 'row' : 'column'} gap={breit ? 'lg' : 'md'}>
        {waehler('modell', 'Normale Fragen und Prüfungen', wahl)}
        {waehler('schnell', 'Schnelle, günstige Nachfragen', wahlSchnell)}
      </Box>,
    )

    // ----- Modell Codex: drei Zwecke, je Modell + Denkstufe, gespeichert in codex-frage/einstellungen.json -----
    const cxListe = cmodelle.length ? cmodelle : CX_ERSATZ
    const cxSpeichern = async (zweck: keyof CodexWahl, teil: Partial<CodexWahl['normal']>) => {
      const alt = await read($, cWahl)
      const neu: CodexWahl = { ...alt, [zweck]: { ...alt[zweck], ...teil } }
      await update($, cWahl, () => neu)
      try {
        await $.fs.write(CX_EINST, JSON.stringify(neu) + '\n')
      } catch {
        $.ui.toast('Konnte die Wahl nicht speichern. Erst „Richte mir den Prüfer ein“ sagen.')
        return
      }
      $.ui.toast(`Codex ${zweck === 'normal' ? 'normal' : zweck === 'schnell' ? 'schnell' : 'tief'}: ${cxName(neu[zweck].modell)} · ${STUFE_NAME[neu[zweck].denken] ?? neu[zweck].denken}`)
    }
    const cxWaehler = (zweck: keyof CodexWahl, titel: string) => {
      const w = cwahl[zweck]
      const m = cxListe.find(x => x.id === w.modell)
      const stufen = m?.stufen.length ? m.stufen : ['low', 'medium', 'high', 'xhigh']
      return (
        <Box key={'cw-' + zweck} flexDirection="column" gap="xs" flexGrow={1} minWidth={22}>
          <Text size="footnote" weight="medium">
            {titel}
          </Text>
          <Select
            key={'cfam-' + zweck}
            label="Modell"
            options={cxListe.map(x => ({ value: x.id, label: x.name }))}
            value={w.modell}
            onSelect={wert => void cxSpeichern(zweck, { modell: wert })}
          />
          <Select
            key={'cstufe-' + zweck}
            label="Denkstufe"
            options={stufen.map(s => ({ value: s, label: STUFE_NAME[s] ?? s }))}
            value={w.denken}
            onSelect={wert => void cxSpeichern(zweck, { denken: wert })}
          />
        </Box>
      )
    }
    const codexModellKarte = karte(
      'codex-modell',
      'subtle',
      kopf('Modell Codex'),
      <Box flexDirection={breit ? 'row' : 'column'} gap={breit ? 'lg' : 'md'}>
        {cxWaehler('normal', 'Normale Prüfungen')}
        {cxWaehler('schnell', 'Schnelle Nachfragen')}
        {cxWaehler('tief', 'Tiefe Prüfung (frisst Limit)')}
      </Box>,
    )

    // ----- Verlauf heute -----
    const zeileVerlauf = (key: string, ok: boolean, start: number, titel: string, sek: number, unten: any, link?: any) => (
      <Box key={key} flexDirection="column">
        <Box flexDirection="row" gap="sm" alignItems="center">
          <Text color={ok ? BLAU : 'warning'}>{ok ? '✓' : '!'}</Text>
          <Text tabular dimColor>
            {uhrzeit(start)}
          </Text>
          <Text wrap="truncate-end">{titel}</Text>
          <Box flexGrow={1} />
          <Text tabular dimColor>
            {dauer(sek)}
          </Text>
        </Box>
        <Box flexDirection="row" gap="sm" paddingLeft="lg">
          <Text size="footnote" dimColor>
            {unten}
          </Text>
          {link}
        </Box>
      </Box>
    )
    const verlaufKarte = karte(
      'verlauf',
      'subtle',
      kopf('Heute'),
      heute.length === 0 && heuteR.length === 0 && heuteC.length === 0 ? <Text dimColor>Heute noch nichts gelaufen.</Text> : null,
      ...[...heute.map(x => ({ x, codex: false })), ...heuteC.map(x => ({ x, codex: true }))]
        .sort((a, b) => b.x.start - a.x.start)
        .slice(0, 12)
        .map(({ x, codex }) =>
          zeileVerlauf(
            (codex ? 'cv-' : 'v-') + x.id,
            x.ergebnis === 'fertig',
            x.start,
            x.titel,
            x.dauer,
            `${codex ? `Codex · ${x.modell}` : `Gemini · ${nameVon(x.modell)}`} · ${tokenText(x.tokens)} Tokens${x.ergebnis !== 'fertig' && x.grund ? ` · ${x.grund}` : ''}`,
            x.protokoll ? <Link href={dateiLink(x.protokoll)} label="Protokoll" /> : null,
          ),
        ),
      ...heuteR
        .slice(0, 6)
        .map(x =>
          zeileVerlauf(
            'rv-' + x.id,
            x.ergebnis === 'fertig' && !x.warnungen,
            x.start,
            x.titel,
            x.dauer,
            `Rechenlauf · ${x.warnungen ? `${x.warnungen} Warnungen` : 'keine Warnung'}${x.ergebnis !== 'fertig' ? ` · ${x.grund}` : ''}`,
            x.log ? <Link href={dateiLink(x.log)} label="Log" /> : null,
          ),
        ),
    )

    return (
      <Box flexDirection="column" gap="md" padding="sm">
        {status}
        {geminiKarten}
        {codexKarten}
        {rechenKarten}
        {limitKarte}
        {modellKarte}
        {codexModellKarte}
        {verlaufKarte}
      </Box>
    )
  })
}
