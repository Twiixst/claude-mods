import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, TurnUsage } from 'claude-code'

import type { Antwort, Hintergrund, Lage, Limit, Meldung, Taetigkeit, Zaehler } from '../types'
import { FENSTER_5H, FENSTER_WOCHE, messpunktAnhaengen, prognose, verlaufBereinigen } from './prognose'
import type { Messpunkt, Prognose, Stufe } from './prognose'
import {
  ANTEIL_H,
  ANTWORT_H,
  FARBE,
  KOPF_H,
  LEISTE_H,
  STUFE,
  TEIL_NAME,
  TEILE,
  UEBERSCHRIFT_H,
  tippHoehe,
  ZEILE2_H,
  ampel,
  prKachelSvg,
  PR_SCHMAL_H,
  type PrArt,
  anteilSvg,
  antwortSvg,
  dauer,
  euro,
  kachelnSvg,
  leisteSvg,
  limitsHoehe,
  limitsSvg,
  prognoseSatz,
  prozent,
  roehrchenText,
  saeulenText,
  tippSvg,
  tokens,
  uhrzeit,
  ueberschriftSvg,
  zeile2Svg,
} from './zeichnen'
import { schaetzBalkenSvg, schaetzeDauer, uhrBreite, uhrHoehe, uhrSvg, ungefaehr } from './uhr'
import type { Aufteilung } from './zeichnen'

// Verbrauch: zeigt über der Befehlszeile, was die HAUPTSITZUNG verbraucht.
// Zeile 1: Kosten, Tokens, Laufzeit. Zeile 2: Nutzungslimits, Chat-Länge und
// wie lange der Cache noch warm ist, dazu "Komprimieren" (mit Rückfrage) und
// "Warm halten". Hilfs-Agenten (Subagents) zählen nicht mit; die zeigt
// savvy-progress. Mit /verbrauch oder "Details" geht die Historie auf.

const PANE = 'verbrauch-details'
const PANE_TITEL = 'Verbrauch'
const MAX_ANTWORTEN = 300

// $.store (bleibt über Sitzungen hinweg)
const AUS = 'aus' // Leiste dauerhaft aus
const EINGEKLAPPT = 'eingeklappt' // zweite Zeile zu
const HINWEIS_AUS = 'hinweisAus' // keine Benachrichtigung nach langen Antworten
const TAGE = 'tage' // € je Tag: { "2026-11-19": 1.23, ... }
const VERLAUF = 'limitVerlauf' // Stand der Limits über die Zeit (alle Chats): [[Zeit, 5 h %, Woche %], ...]
const VERLAUF_VERSION = 'limitVerlaufVersion' // 2 = aufgeräumt (ab 0.5.0)
const DAUERN = 'dauern' // Dauer fertiger Antworten (alle Chats) für die Zeitschätzung: [[Sekunden, 1 = Hintergrund-Meldung], ...]
let dauern: [number, number][] = []
const HG_DAUERN = 'hintergrundDauern' // Dauer fertiger Hintergrund-Aufgaben je Schlüssel: { "messung2b.js": [Sekunden, ...] }
let hgDauern: Record<string, number[]> = {}
const hintergrund = atom({ plugin: 'verbrauch', key: 'hintergrund' } as const, [] as Hintergrund[])

/** Beschreibt eine Hintergrund-Aufgabe verständlich und wählt den Schlüssel für die Zeitschätzung. */
export const beschreibeHintergrund = (befehl: string, beschreibung?: string): Omit<Hintergrund, 'id' | 'start'> => {
  const titel = befehl.match(/--titel\s+"([^"]+)"/)?.[1] ?? befehl.match(/--titel\s+'([^']+)'/)?.[1]
  const dauerMin = befehl.match(/--dauer\s+(\d+(?:[.,]\d+)?)/)?.[1]
  if (/gemini-frage\.js/.test(befehl)) {
    if (/--nur-limit/.test(befehl)) return { was: 'Antigravity: Limit abfragen', schluessel: 'gemini-limit', vorgabe: null }
    const schnell = /--schnell/.test(befehl)
    return { was: `Gemini ${schnell ? '(schnell) ' : ''}prüft: ${titel ?? beschreibung ?? 'Frage'}`, schluessel: schnell ? 'gemini-schnell' : 'gemini', vorgabe: null }
  }
  if (/codex-frage\.js/.test(befehl)) {
    if (/--nur-limit/.test(befehl)) return { was: 'Codex: Limit lesen', schluessel: 'codex-limit', vorgabe: null }
    const art = /--tief/.test(befehl) ? 'tief' : /--schnell/.test(befehl) ? 'schnell' : ''
    return { was: `Codex ${art ? `(${art}) ` : ''}prüft: ${titel ?? beschreibung ?? 'Frage'}`, schluessel: art ? `codex-${art}` : 'codex', vorgabe: null }
  }
  if (/lauf\.js/.test(befehl)) {
    return { was: `Rechenlauf: ${titel ?? beschreibung ?? 'ohne Titel'}`, schluessel: `lauf:${titel ?? ''}`, vorgabe: dauerMin ? Math.round(parseFloat(dauerMin.replace(',', '.')) * 60) : null }
  }
  const skript = befehl.match(/([\w.-]+\.(?:m?js|ts|py|ps1|sh))\b/)?.[1]
  const was = beschreibung?.trim() || (skript ? `Skript ${skript}` : befehl.replace(/\s+/g, ' ').slice(0, 80))
  return { was, schluessel: skript ?? was.slice(0, 40), vorgabe: null }
}
// Was Claude gerade tut: aktueller Plan-Schritt (aus der Aufgabenliste der App) und letztes Werkzeug.
const taetigkeit = atom({ plugin: 'verbrauch', key: 'taetigkeit' } as const, { schritt: '', nr: 0, von: 0, tun: '' } as Taetigkeit)
let planSchritte: { text: string; status: string }[] = []
const dateiName = (p: unknown): string => (typeof p === 'string' ? p.split(/[\\/]/).pop() ?? p : 'Datei')
/** Übersetzt einen Werkzeug-Aufruf in einen kurzen deutschen Satz; null = nicht anzeigen. */
export const beschreibeWerkzeug = (w: Record<string, unknown>): string | null => {
  const tool = String(w.tool ?? '')
  const s = (k: string) => (typeof w[k] === 'string' ? (w[k] as string) : '')
  switch (tool) {
    case 'Read':
      return `liest ${dateiName(w.file_path)}`
    case 'Edit':
    case 'MultiEdit':
      return `ändert ${dateiName(w.file_path)}`
    case 'Write':
      return `schreibt ${dateiName(w.file_path)}`
    case 'Grep':
      return `sucht „${s('pattern').slice(0, 40)}“`
    case 'Glob':
      return 'sucht Dateien'
    case 'Bash':
    case 'PowerShell': {
      const b = s('command')
      if (/gemini-frage\.js|codex-frage\.js|lauf\.js/.test(b)) return beschreibeHintergrund(b, s('description')).was
      return s('description') ? `Befehl: ${s('description')}` : 'führt einen Befehl aus'
    }
    case 'Agent':
      return `Hilfs-Agent: ${s('description') || 'arbeitet'}`
    case 'WebSearch':
    case 'WebFetch':
      return 'sucht im Internet'
    case 'Skill':
      return `liest Anleitung ${s('skill')}`
    case 'mcp__ccd_turn__wrap_up':
      return 'fasst zusammen'
    case 'ToolSearch':
    case 'mcp__ccd_turn__update_plan':
    case 'mcp__ccd_session__mark_chapter':
      return null
  }
  if (tool.includes('Claude_Browser') || tool.includes('claude-in-chrome')) return 'bedient den Browser'
  if (tool.includes('computer-use')) return 'bedient den Bildschirm'
  return tool.startsWith('mcp__') ? `nutzt ${tool.split('__').pop()}` : `nutzt ${tool}`
}
/** Verfolgt die Aufgabenliste der App (update_plan) und gibt den laufenden Schritt zurück. */
export const planFortschreiben = (w: Record<string, unknown>): { schritt: string; nr: number; von: number } => {
  const items = w.items as { content?: string; status?: string }[] | undefined
  if (Array.isArray(items)) planSchritte = items.map(i => ({ text: String(i.content ?? ''), status: String(i.status ?? 'pending') }))
  const fertig = (i: number) => planSchritte[i] && (planSchritte[i]!.status = 'completed')
  if (Array.isArray(w.done)) for (const n of w.done as number[]) fertig(n - 1)
  if (typeof w.start === 'number') {
    planSchritte.forEach(p => p.status === 'in_progress' && (p.status = 'pending'))
    if (planSchritte[w.start - 1]) planSchritte[w.start - 1]!.status = 'in_progress'
  }
  if (w.advance === true) {
    const i = planSchritte.findIndex(p => p.status === 'in_progress')
    if (i >= 0) fertig(i)
    const n = planSchritte.findIndex(p => p.status === 'pending')
    if (n >= 0) planSchritte[n]!.status = 'in_progress'
  }
  const i = planSchritte.findIndex(p => p.status === 'in_progress')
  return i < 0 ? { schritt: '', nr: 0, von: 0 } : { schritt: planSchritte[i]!.text, nr: i + 1, von: planSchritte.length }
}
/** Schätzung für eine Hintergrund-Aufgabe: feste Vorgabe, sonst Median der bisherigen Dauern (ab 1). */
const hgSchaetzung = (h: Hintergrund): number | null => {
  if (h.vorgabe) return h.vorgabe
  const d = [...(hgDauern[h.schluessel] ?? [])].sort((a, b) => a - b)
  return d.length ? d[Math.floor(d.length / 2)]! : null
}
// Arbeitet Antigravity gerade? (aus den Dateien der Mod antigravity, alle 10 s gelesen)
let agArbeit: { start: number; gemini: boolean; art: PrArt } | null = null
let AG_ORDNER = ''
const AUFWAND: Record<string, string> = { low: 'niedrig', medium: 'mittel', high: 'hoch', xhigh: 'sehr hoch', max: 'maximal' }

// Cache: In Claude Code (Abo) hält der Zwischenspeicher 1 Stunde nach der letzten Anfrage.
const CACHE_DAUER = 60 * 60_000
const WARM_AB = 50 * 60_000 // ab diesem Alter frischt "Warm halten" den Cache auf
const WARM_HOECHSTENS = 2 * 60 * 60_000 // "Warm halten" hört spätestens nach 2 Stunden auf
// Chat-Länge (Tokens, die jede Antwort neu liest)
const KONTEXT_TIPP = 80_000 // ab hier lohnt sich Komprimieren, wenn der Cache kalt ist
const KONTEXT_GRENZE = 250_000 // ab hier ist der Chat sehr lang (Anzeige voll)
const LANGE_ANTWORT = 60_000 // ab 1 Minute Arbeit gibt es eine Benachrichtigung

// ---------------------------------------------------------------------------
// PREISLISTE – NUR EINE SCHÄTZUNG
// Stand: 16.11.2026, übernommen aus savvy-progress 1.2.1 (PRICES).
// US-Dollar je 1 Million Tokens: Eingabe, Ausgabe, Cache lesen, Cache schreiben.
// Claude Code meldet nur Tokens, kein Geld. Cache-Schreiben wird zum 1-Stunden-
// Preis (2 × Eingabe) gerechnet, so schreibt Claude Code im Abo. Mit einem Abo
// zahlst du nicht pro Token: Die Zahl zeigt, was es über die API ungefähr kosten
// würde. Neue Preise: einfach die Zeilen unten ändern (erste passende Zeile gilt).
// ---------------------------------------------------------------------------
type Preis = [ein: number, aus: number, cacheLesen: number, cacheSchreiben: number]

const PREISE: [RegExp, Preis][] = [
  [/(fable|mythos)-5-1/, [10, 50, 0.25, 20]],
  [/fable|mythos/, [10, 50, 1, 20]],
  [/opus-5-5/, [4, 20, 0.2, 8]],
  [/opus/, [5, 25, 0.5, 10]],
  [/sonnet-5-5/, [2, 10, 0.1, 4]],
  [/sonnet-5/, [2, 10, 0.2, 4]],
  [/sonnet/, [3, 15, 0.3, 6]],
  [/haiku-5-5/, [0.1, 0.5, 0.01, 0.2]],
  [/haiku/, [1, 5, 0.1, 2]],
]
const PREIS_UNBEKANNT: Preis = [4, 20, 0.2, 8]
// Haiku 5.5 kostet mehr, wenn eine Anfrage über 100.000 Tokens lang ist.
const HAIKU_LANG_AB = 100_000
const HAIKU_LANG: Preis = [0.5, 2.5, 0.05, 1]

// Die Preise sind in US-Dollar; angezeigt wird nur Euro.
// Wechselkurs, ebenfalls nur geschätzt (Stand 16.11.2026).
const EUR_JE_USD = 0.86

const preisVon = (modell: string, laenge: number): Preis => {
  const id = modell.toLowerCase()
  if (laenge > HAIKU_LANG_AB && /haiku-5-5/.test(id)) return HAIKU_LANG
  return PREISE.find(([re]) => re.test(id))?.[1] ?? PREIS_UNBEKANNT
}

type Verbrauch = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

const zaehlerVon = (u: Verbrauch, modell: string, istEineAnfrage: boolean): Zaehler => {
  const ein = u.input_tokens || 0
  const aus = u.output_tokens || 0
  const cacheLesen = u.cache_read_input_tokens || 0
  const cacheSchreiben = u.cache_creation_input_tokens || 0
  const [pe, pa, pl, ps] = preisVon(modell, istEineAnfrage ? ein + cacheLesen + cacheSchreiben : 0)
  return { ein, aus, cacheLesen, cacheSchreiben, usd: (ein * pe + aus * pa + cacheLesen * pl + cacheSchreiben * ps) / 1e6 }
}
const zaehlerAusTurn = (u: TurnUsage, istEineAnfrage: boolean): Zaehler => zaehlerVon(u, u.model || '', istEineAnfrage)

const plus = (a: Zaehler, b: Zaehler): Zaehler => ({
  ein: a.ein + b.ein,
  aus: a.aus + b.aus,
  cacheLesen: a.cacheLesen + b.cacheLesen,
  cacheSchreiben: a.cacheSchreiben + b.cacheSchreiben,
  usd: a.usd + b.usd,
})
const NULL: Zaehler = { ein: 0, aus: 0, cacheLesen: 0, cacheSchreiben: 0, usd: 0 }

// ---------------------------------------------------------------------------
// Zustand der Sitzung (bleibt beim Neuladen des Mods erhalten)
// ---------------------------------------------------------------------------
const antworten = atom({ plugin: 'verbrauch', key: 'antworten' } as const, [], { shape: 'antworten-1' })
const jetzt = atom({ plugin: 'verbrauch', key: 'jetzt' } as const, 0)
const versteckt = atom({ plugin: 'verbrauch', key: 'versteckt' } as const, false)
const lage = atom({ plugin: 'verbrauch', key: 'lage' } as const, null)
const cacheZeit = atom({ plugin: 'verbrauch', key: 'cacheZeit' } as const, 0)
const warmBis = atom({ plugin: 'verbrauch', key: 'warmBis' } as const, 0)
const eingeklappt = atom({ plugin: 'verbrauch', key: 'eingeklappt' } as const, false)
const frageKomprimieren = atom({ plugin: 'verbrauch', key: 'frageKomprimieren' } as const, false)
const meldung = atom({ plugin: 'verbrauch', key: 'meldung' } as const, null)

// ---------------------------------------------------------------------------
// Anzeige-Hilfen
// ---------------------------------------------------------------------------
const vorWieLange = (ms: number): string => (ms < 60_000 ? 'gerade eben' : `vor ${dauer(ms)}`)

const modellName = (id: string): string => {
  const m = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(id)
  const [, familie = '', haupt = '', neben] = m ?? []
  if (!familie) return id.replace(/^claude-/, '') || '—'
  return `${familie[0]!.toUpperCase()}${familie.slice(1).toLowerCase()} ${haupt}${neben ? `.${neben}` : ''}`
}

/**
 * Macht aus dem Text, mit dem eine Antwort beginnt, eine lesbare Zeile:
 * Meldungen der App (Hintergrund-Aufgabe fertig, Befehl, Neben-Sitzung) werden
 * übersetzt und mit ⚙ markiert, Markierungen um eingefügten Text entfernt (📋).
 */
export const frageSauber = (text: string): string => {
  const roh = text ?? ''
  const kurz = (s: string) => {
    const t = s.replace(/\s+/g, ' ').trim()
    return t.length > 90 ? `${t.slice(0, 89)}…` : t
  }
  const tag = (name: string) => roh.match(new RegExp(`<${name}>([\\s\\S]*?)(?:</${name}>|$)`))?.[1]?.trim()
  if (roh.startsWith('⚙')) return kurz(roh)
  // Eine Hintergrund-Aufgabe (z. B. ein Rechenlauf oder Gemini) hat sich gemeldet
  if (/<task-notification>/.test(roh)) {
    const zusammen = tag('summary') ?? ''
    const status = tag('status') ?? ''
    const befehl = zusammen.match(/"([^"]+)"/)?.[1]
    const was = befehl ?? zusammen.replace(/^Background (command|task|agent)\s*/i, '')
    const wie = /fail|error/i.test(status + zusammen) ? 'fehlgeschlagen' : /kill|stop|abort/i.test(status) ? 'gestoppt' : 'fertig'
    return kurz(`⚙ Hintergrund-Aufgabe ${wie}${was ? `: ${was}` : ''}`)
  }
  if (/<side-sessions-event>/.test(roh)) return '⚙ Meldung einer Neben-Sitzung'
  if (/<ci-monitor-event>/.test(roh)) return '⚙ Meldung zum Pull-Request'
  const befehlName = tag('command-name')
  if (befehlName) {
    const args = tag('command-args')
    return kurz(`⚙ Befehl ${befehlName}${args ? ` ${args}` : ''}`)
  }
  const eingefuegt = /<\/?\s*pasted[_ ]?content\b/i.test(roh) || roh.startsWith('📋')
  const ohne = roh
    .replace(/^📋\s*/, '')
    .replace(/<system-reminder>[\s\S]*?(<\/system-reminder>|$)/g, ' ')
    .replace(/<local-command-caveat>[\s\S]*?(<\/local-command-caveat>|$)/g, ' ')
    .replace(/<\/?\s*pasted[_ ]?content\b[^>]*>?/gi, ' ')
    .replace(/<\/?[a-z][\w-]*(\s[^>]*)?>/gi, ' ')
  const k = kurz(ohne)
  return eingefuegt ? `📋 ${k}` : k || '(ohne Text)'
}

const summe = (liste: readonly Antwort[]): Zaehler => liste.reduce<Zaehler>((s, a) => plus(s, a), NULL)

const eurVon = (z: Zaehler): number => z.usd * EUR_JE_USD

/** Wofür das Geld ging: Kosten je Teil, nach den Preisen des Modells der Antwort. */
const aufteilungVon = (liste: readonly Antwort[]): Aufteilung => {
  const auf: Aufteilung = {
    ein: { tokens: 0, eur: 0 },
    aus: { tokens: 0, eur: 0 },
    cacheLesen: { tokens: 0, eur: 0 },
    cacheSchreiben: { tokens: 0, eur: 0 },
  }
  for (const a of liste) {
    const preis = preisVon(a.modell, 0)
    const roh = TEILE.map((t, i) => a[t] * (preis[i] ?? 0))
    const rohSumme = roh.reduce((x, y) => x + y, 0)
    TEILE.forEach((t, i) => {
      auf[t].tokens += a[t]
      auf[t].eur += rohSumme > 0 ? ((roh[i] ?? 0) / rohSumme) * eurVon(a) : 0
    })
  }
  return auf
}

const alleTokens = (z: Zaehler): number => z.ein + z.aus + z.cacheLesen + z.cacheSchreiben

/** Was das Neu-Schreiben des ganzen Chats in den Cache ungefähr kostet (€). */
const neuSchreibenEur = (kontext: number, modell: string): number => ((kontext * preisVon(modell, 0)[3]) / 1e6) * EUR_JE_USD

const limitVon = (l: Lage | null, art: string): Limit | undefined => l?.limits.find(x => x.art === art)

const RANG: Record<Stufe, number> = { voll: 3, knapp: 2, reicht: 1, offen: 0 }

/** Prognose für ein Limit, wenn Claude Code Stand und Zeitpunkt des Zurücksetzens meldet. */
const prognoseVon = (verlauf: readonly Messpunkt[], x: Limit | undefined, welches: 1 | 2, fenster: number, t: number): Prognose | null =>
  x && x.zurueck && x.zurueck > t ? prognose(verlauf, welches, x.prozent, x.zurueck, fenster, t) : null

const verlaufAus = (roh: unknown): Messpunkt[] => (Array.isArray(roh) ? (roh as Messpunkt[]) : [])

/** Datum (Ortszeit) als "2026-11-19". */
const tagVon = (ms: number): string => {
  const d = new Date(ms)
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// Arbeit mit $ (als Funktionen oben in der Datei, so verlangt es Claude Code)
// ---------------------------------------------------------------------------
// Beginn der Sitzung (bei einer fortgesetzten Sitzung ihr erster Start).
let sitzungStart = 0
// Gibt es die Mod Antigravity (Befehl /antigravity)? Dann zeigt die Detailansicht einen Knopf dorthin.
let antigravityDa = false
let AG_LIMIT = ''
let agRest5: number | null = null
let CX_LIMIT = ''
let CX_ORDNER = ''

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
/** Pfade der Prüfer-Dateien aus dem ~/.claude-Ordner dieses Rechners. */
async function pfade($: { env: { get: (n: string) => Promise<string | undefined> } }) {
  if (AG_ORDNER) return
  const c = await claudeOrdner($)
  if (!c) return
  AG_LIMIT = `${c}/gemini-frage/limit.json`
  CX_LIMIT = `${c}/codex-frage/limit.json`
  CX_ORDNER = `${c}/codex-frage/laeufe`
  AG_ORDNER = `${c}/gemini-frage`
}
let cxRest5: number | null = null
// Läuft gerade eine Warmhalte-Anfrage?
let warmLaeuft = false
// Arbeitet Claude in der Hauptsitzung gerade an einer Antwort?
let arbeitet = false

// Zwischenstand aus dem gemeinsamen Speicher (alle Chats). Das Fenster liest nur diese Kopien,
// damit es sofort zeichnen kann; aufgefrischt wird alle 10 s und nach jedem Schreiben.
let tageKopie: Record<string, number> | null = null
let verlaufKopie: Messpunkt[] | null = null
async function tageLesen($: EngineInterface): Promise<Record<string, number>> {
  const roh = await $.store.get(TAGE)
  tageKopie = roh && typeof roh === 'object' ? (roh as Record<string, number>) : {}
  return tageKopie
}

async function tagAddieren($: EngineInterface, ms: number, eur: number): Promise<void> {
  if (!(eur > 0)) return
  const tage = await tageLesen($)
  const tag = tagVon(ms)
  const neu: Record<string, number> = { ...tage, [tag]: (tage[tag] ?? 0) + eur }
  const behalten = Object.keys(neu).sort().slice(-40)
  tageKopie = Object.fromEntries(behalten.map(k => [k, neu[k] ?? 0]))
  await $.store.set(TAGE, tageKopie)
}

/** Liest den Limit-Verlauf; ein Verlauf aus Version 0.4 wird einmal aufgeräumt. */
async function verlaufLesen($: EngineInterface): Promise<Messpunkt[]> {
  const roh = verlaufAus(await $.store.get(VERLAUF))
  verlaufKopie = roh
  if ((await $.store.get(VERLAUF_VERSION)) === 2) return roh
  const sauber = verlaufBereinigen(roh)
  verlaufKopie = sauber
  await $.store.set(VERLAUF, sauber)
  await $.store.set(VERLAUF_VERSION, 2)
  return sauber
}

async function lageHolen($: EngineInterface): Promise<void> {
  try {
    const u = await $.session.usage()
    const neu: Lage = {
      kontext: u.context.tokens ?? 0,
      fenster: u.context.window,
      limits: u.rateLimits.map(r => {
        const zurueck = r.resetsAt ? Date.parse(r.resetsAt) : NaN
        return { art: r.kind, prozent: r.percentUsed, zurueck: Number.isFinite(zurueck) ? zurueck : null }
      }),
    }
    await update($, lage, () => neu)
    // Verlauf der Limits merken (für die Prognose im Fenster)
    // Jeder Chat meldet den Stand seiner eigenen letzten Anfrage. Ein Stand aus einem schon
    // abgelaufenen Fenster ist veraltet und zählt nicht.
    const t = await $.clock.now()
    const aktuell = (art: string, fenster: number): { p: number | null; start: number | null } => {
      const x = limitVon(neu, art)
      if (!x || (x.zurueck !== null && x.zurueck <= t)) return { p: null, start: null }
      return { p: x.prozent, start: x.zurueck !== null ? x.zurueck - fenster : null }
    }
    const a5 = aktuell('five_hour', FENSTER_5H)
    const aw = aktuell('seven_day', FENSTER_WOCHE)
    if (a5.p !== null || aw.p !== null) {
      const alt = await verlaufLesen($)
      const neuVerlauf = messpunktAnhaengen(alt, [t, a5.p, aw.p], a5.start, aw.start)
      if (neuVerlauf.length !== alt.length || neuVerlauf[neuVerlauf.length - 1] !== alt[alt.length - 1]) {
        verlaufKopie = neuVerlauf
        await $.store.set(VERLAUF, neuVerlauf)
      }
    }
  } catch {
    // keine Zahlen verfügbar: alte behalten
  }
}

/** Kurze Rückmeldung in der Leiste (ms = 0: bleibt stehen, bis sie ersetzt wird). */
async function melden($: EngineInterface, text: string, farbe: string, ms = 8000): Promise<void> {
  const t = await $.clock.now()
  const neu: Meldung = { text, farbe, bis: ms > 0 ? t + ms : 0 }
  await update($, meldung, () => neu)
}

async function warmHalten($: EngineInterface, t: number): Promise<void> {
  if (warmLaeuft) return
  const bis = await read($, warmBis)
  if (!bis) return
  if (t >= bis) {
    await update($, warmBis, () => 0)
    return
  }
  if (arbeitet) return
  const liste = await read($, antworten)
  const zuletzt = await read($, cacheZeit)
  if (!zuletzt) return
  const alter = t - zuletzt
  if (alter >= CACHE_DAUER - 60_000) {
    // Schon (fast) kalt: Anstupsen würde den ganzen Chat neu schreiben. Lieber aufhören.
    await update($, warmBis, () => 0)
    return
  }
  if (alter < WARM_AB) return

  warmLaeuft = true
  try {
    const r = await $.model.fork({
      prompt: 'Kurze technische Prüfung, damit der Zwischenspeicher frisch bleibt. Antworte sofort, ohne nachzudenken und ohne Werkzeuge, nur mit: ok',
    })
    const ende = await $.clock.now()
    const nutzung = 'usage' in r ? r.usage : undefined
    if (nutzung) {
      const modell = liste[liste.length - 1]?.modell ?? ''
      const z = zaehlerVon(nutzung, modell, true)
      await update($, antworten, l =>
        [
          ...l,
          {
            ...z,
            id: `warm-${ende}`,
            nr: (l[l.length - 1]?.nr ?? 0) + 1,
            frage: '🔥 Cache warm gehalten',
            modell,
            start: t,
            ende,
            schritte: 1,
            status: 'fertig' as const,
          },
        ].slice(-MAX_ANTWORTEN),
      )
      await tagAddieren($, ende, eurVon(z))
    }
    if (r.isAnswered) await update($, cacheZeit, () => ende)
  } catch {
    // nicht schlimm: beim nächsten Takt wieder
  } finally {
    warmLaeuft = false
  }
}

async function tick($: EngineInterface): Promise<void> {
  await pfade($)
  const t = await $.clock.now()
  await lageHolen($)
  await update($, jetzt, () => t)
  await warmHalten($, t)
  try {
    await tageLesen($)
  } catch {}
  try {
    // Mod „Prüfer“ (früher „Antigravity“) vorhanden? Dann Kachel mit Knopf dorthin.
    antigravityDa = (await $.command.list()).some(c => c.name === 'pruefer' || c.name === 'antigravity')
    // Gemini-Limit (5 Std.) für die Prüfer-Kachel: nur die lokale Datei der Mod, keine Anfrage
    if (antigravityDa) {
      const x = JSON.parse(await $.fs.read(AG_LIMIT)) as { fuenfStunden?: { rest: number } }
      agRest5 = typeof x.fuenfStunden?.rest === 'number' ? x.fuenfStunden.rest : null
    }
  } catch {}
  try {
    // Codex-Limit (5 Std.) aus der Datei von codex-frage.js; abgelaufenes Fenster = wieder voll
    if (antigravityDa) {
      const x = JSON.parse(await $.fs.read(CX_LIMIT)) as { fuenfStunden?: { rest: number; neu: number | null } | null }
      const f = x.fuenfStunden
      cxRest5 = f && typeof f.rest === 'number' ? (f.neu && f.neu < t ? 100 : f.rest) : null
    }
  } catch {}
  if (antigravityDa) agArbeit = await antigravityArbeit($, t)
  // Hintergrund-Aufgaben ohne Ende-Meldung nach 12 Std. vergessen
  const hg = await read($, hintergrund)
  if (hg.some(h => t - h.start > 12 * 3600_000)) await update($, hintergrund, l => l.filter(h => t - h.start <= 12 * 3600_000))
}

/** Liest, ob Gemini, Codex oder ein Rechenlauf gerade arbeitet: frühester Start, Lebenszeichen < 45 s; KI vor Rechenlauf. */
async function antigravityArbeit($: EngineInterface, t: number): Promise<{ start: number; gemini: boolean; art: PrArt } | null> {
  let best: { start: number; gemini: boolean; art: PrArt } | null = null
  const quellen: [string, PrArt][] = [
    [`${AG_ORDNER}/laeufe`, 'gemini'],
    [CX_ORDNER, 'codex'],
    [`${AG_ORDNER}/rechenlaeufe`, 'lauf'],
  ]
  for (const [ordner, art] of quellen) {
    try {
      for (const d of await $.fs.list(ordner)) {
        if (!d.name.endsWith('.json')) continue
        try {
          const x = JSON.parse(await $.fs.read(`${ordner}/${d.name}`)) as { start?: number; lebt?: number }
          if (!x.start || !x.lebt || t - x.lebt > 45_000) continue
          const ki = art !== 'lauf'
          if (!best || (ki && !best.gemini) || (ki === best.gemini && x.start < best.start)) best = { start: x.start, gemini: ki, art }
        } catch {}
      }
    } catch {}
  }
  return best
}

async function fensterUmschalten($: EngineInterface): Promise<boolean> {
  const offen = (await $.ui.panes()).some(p => p.id === PANE)
  if (offen) {
    await $.ui.close({ id: PANE })
    return false
  }
  await tick($)
  await $.ui.open({ id: PANE, title: PANE_TITEL })
  return true
}

async function einklappenUmschalten($: EngineInterface): Promise<void> {
  const neu = !(await read($, eingeklappt))
  await update($, eingeklappt, () => neu)
  await $.store.set(EINGEKLAPPT, neu)
}

async function warmUmschalten($: EngineInterface): Promise<void> {
  const t = await $.clock.now()
  const bis = await read($, warmBis)
  if (bis > t) {
    await update($, warmBis, () => 0)
    await melden($, 'Warm halten ist aus.', FARBE.kalt, 5000)
    return
  }
  const zuletzt = await read($, cacheZeit)
  if (!zuletzt || t - zuletzt >= CACHE_DAUER - 60_000) {
    await melden($, 'Der Cache ist schon kalt. Warm halten geht erst wieder nach der nächsten Antwort.', FARBE.kalt)
    return
  }
  await update($, warmBis, () => t + WARM_HOECHSTENS)
  await melden($, `Warm halten ist an, bis ${uhrzeit(t + WARM_HOECHSTENS)}. Kurz vor Ablauf frischt der Mod den Cache auf (je ≈ 0,03 €).`, FARBE.warm)
}

async function komprimieren($: EngineInterface, claudeArbeitet: boolean): Promise<void> {
  await update($, frageKomprimieren, () => false)
  if (claudeArbeitet || arbeitet) {
    await melden($, 'Claude arbeitet gerade. Komprimieren geht erst, wenn die Antwort fertig ist – dann bitte nochmal drücken.', FARBE.achtung)
    return
  }
  await melden($, 'Chat wird komprimiert … das dauert etwa eine Minute.', FARBE.cacheSchreiben, 0)
  try {
    const r = await $.session.compact()
    if ('skip' in r && r.skip) {
      await melden($, `Komprimieren wurde übersprungen: ${r.skip}`, FARBE.achtung)
      return
    }
    const t = await $.clock.now()
    await update($, cacheZeit, () => t)
    await lageHolen($)
    await melden($, 'Fertig: Der Chat ist komprimiert.', FARBE.gut)
  } catch (fehler) {
    await melden($, `Komprimieren hat nicht geklappt: ${fehler instanceof Error ? fehler.message : String(fehler)}`, FARBE.kritisch, 15_000)
  }
}

/** Liest den Verlauf und rechnet die Prognosen für 5 h und Woche. */
async function prognosenHolen($: EngineInterface, l: Lage | null, t: number): Promise<{ p5: Prognose | null; pw: Prognose | null }> {
  const verlauf = verlaufKopie ?? (await verlaufLesen($))
  return {
    p5: prognoseVon(verlauf, limitVon(l, 'five_hour'), 1, FENSTER_5H, t),
    pw: prognoseVon(verlauf, limitVon(l, 'seven_day'), 2, FENSTER_WOCHE, t),
  }
}

// ---------------------------------------------------------------------------
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const gestartet = await next(e)
    try {
      sitzungStart = (await $.session.usage()).startedAt
    } catch {
      sitzungStart = await $.clock.now()
    }
    const gemerkt = await $.store.get(DAUERN)
    const hg = await $.store.get(HG_DAUERN)
    hgDauern = hg && typeof hg === 'object' && !Array.isArray(hg) ? (hg as Record<string, number[]>) : {}
    dauern = Array.isArray(gemerkt) ? (gemerkt as [number, number][]).filter(x => Array.isArray(x) && typeof x[0] === 'number') : []
    const zu = (await $.store.get(EINGEKLAPPT)) === true
    await update($, eingeklappt, () => zu)
    await $.command.register({
      name: 'verbrauch',
      description: 'Verbrauch der Hauptsitzung: /verbrauch (Details) | an | aus | hinweis an | hinweis aus',
    })
    await tick($)
    // Laufzeit, Limits und Cache-Uhr zählen weiter, auch wenn Claude gerade nichts tut.
    $.clock.every(10_000, () => void tick($))
    return gestartet
  })

  on('command.run', { command: 'verbrauch' }, async ($, e) => {
    const arg = (e.args ?? '').trim().toLowerCase()
    if (arg === 'aus' || arg === 'off') {
      await $.store.set(AUS, true)
      return { text: 'Verbrauchs-Leiste ist AUS (auch in neuen Sitzungen). Wieder einschalten: /verbrauch an' }
    }
    if (arg === 'an' || arg === 'on') {
      await $.store.set(AUS, false)
      await update($, versteckt, () => false)
      await tick($)
      return { text: 'Verbrauchs-Leiste ist AN. Ausschalten: /verbrauch aus · Details: /verbrauch' }
    }
    if (arg === 'hinweis aus') {
      await $.store.set(HINWEIS_AUS, true)
      return { text: 'Keine Benachrichtigung mehr nach langen Antworten. Wieder an: /verbrauch hinweis an' }
    }
    if (arg === 'hinweis an') {
      await $.store.set(HINWEIS_AUS, false)
      return { text: 'Nach Antworten, die länger als 1 Minute dauern, kommt eine Benachrichtigung.' }
    }
    const offen = await fensterUmschalten($)
    return { text: offen ? 'Verbrauchs-Fenster geöffnet.' : 'Verbrauchs-Fenster geschlossen.' }
  })

  // Eine neue Antwort der Hauptsitzung beginnt.
  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const start = await $.clock.now()
    arbeitet = true
    await update($, antworten, liste => {
      // Eine ältere Antwort, deren Ende nie gemeldet wurde, gilt als abgebrochen.
      const alt = liste.map((a): Antwort => (a.status === 'laeuft' ? { ...a, status: 'abgebrochen', ende: a.ende ?? start } : a))
      const neu: Antwort = {
        ...NULL,
        id: e.turnId,
        nr: (liste[liste.length - 1]?.nr ?? 0) + 1,
        frage: frageSauber(e.text),
        modell: '',
        start,
        ende: null,
        schritte: 0,
        status: 'laeuft',
      }
      return [...alt, neu].slice(-MAX_ANTWORTEN)
    })
    await update($, frageKomprimieren, () => false)
    await update($, jetzt, () => start)
    // Neue Antwort: noch kein Werkzeug; der Plan-Schritt bleibt, falls die Aufgabe weiterläuft.
    await update($, taetigkeit, x => ({ ...x, tun: '' }))
    return next(e)
  })

  // Jede einzelne Anfrage an das Modell: Zahlen live dazurechnen.
  on('turn.step', async function* ($, e, next) {
    const ergebnis = yield* next(e)
    const u = ergebnis.usage
    if (e.agentId !== undefined || !u) return ergebnis
    const z = zaehlerAusTurn(u, true)
    const t = await $.clock.now()
    await update($, antworten, liste => {
      const zielId = liste.some(a => a.id === e.turnId) ? e.turnId : [...liste].reverse().find(a => a.status === 'laeuft')?.id
      return liste.map(a => (a.id !== zielId ? a : { ...a, ...plus(a, z), modell: u.model || e.model, aufwand: typeof e.effort === 'string' ? e.effort : a.aufwand, schritte: a.schritte + 1 }))
    })
    await update($, cacheZeit, () => t)
    return ergebnis
  })

  // Hintergrund-Aufgaben: Start erkennen (Befehl oder Hilfs-Agent mit run_in_background) …
  on('tool.call', async ($, e, next) => {
    // Erst festhalten, was Claude gerade tut (nur die Hauptsitzung, nicht Hilfs-Agenten).
    const roh = e as unknown as Record<string, unknown>
    if (roh.agentId === undefined) {
      if (roh.tool === 'mcp__ccd_turn__update_plan') {
        const p = planFortschreiben(roh)
        await update($, taetigkeit, x => ({ ...x, ...p }))
      } else {
        const tun = beschreibeWerkzeug(roh)
        if (tun) await update($, taetigkeit, x => (x.tun === tun ? x : { ...x, tun }))
      }
    }
    const ergebnis = await next(e)
    const ein = e as unknown as { tool: string; agentId?: string; run_in_background?: boolean; command?: string; description?: string }
    if (ein.agentId !== undefined || !ein.run_in_background || !('result' in ergebnis) || !ergebnis.result) return ergebnis
    const res = ergebnis.result as { backgroundTaskId?: string; agentId?: string }
    const id = ein.tool === 'Agent' ? res.agentId : res.backgroundTaskId
    if (!id) return ergebnis
    const info =
      ein.tool === 'Agent'
        ? { was: `Hilfs-Agent: ${ein.description ?? 'ohne Beschreibung'}`, schluessel: 'agent', vorgabe: null }
        : beschreibeHintergrund(ein.command ?? '', ein.description)
    const start = await $.clock.now()
    await update($, hintergrund, liste => [...liste.filter(h => h.id !== id), { id, start, ...info }].slice(-20))
    return ergebnis
  })

  // … und Ende erkennen: die App meldet sie mit <task-notification> und derselben Kennung.
  on('prompt.submit', async ($, e, next) => {
    const text = (e as unknown as { text?: string }).text ?? ''
    if (text.includes('<task-notification>')) {
      const t = await $.clock.now()
      const bloecke = text.split('<task-notification>').slice(1)
      for (const b of bloecke) {
        const id = b.match(/<task-id>([^<]+)<\/task-id>/)?.[1]?.trim()
        const status = b.match(/<status>([^<]+)<\/status>/)?.[1] ?? ''
        if (!id) continue
        const h = (await read($, hintergrund)).find(x => x.id === id)
        if (!h) continue
        if (/complet/i.test(status)) {
          const liste = [...(hgDauern[h.schluessel] ?? []), Math.round((t - h.start) / 1000)].slice(-20)
          hgDauern = { ...hgDauern, [h.schluessel]: liste }
          await $.store.set(HG_DAUERN, hgDauern)
        }
        await update($, hintergrund, l => l.filter(x => x.id !== id))
      }
    }
    return next(e)
  })

  // Die Antwort ist fertig.
  on('turn.complete', async ($, e, next) => {
    const antwort = await next(e)
    if (e.agentId !== undefined) return antwort
    const ende = await $.clock.now()
    arbeitet = false
    planSchritte = []
    await update($, taetigkeit, () => ({ schritt: '', nr: 0, von: 0, tun: '' }))
    const status: Antwort['status'] = e.reason === 'answer' ? 'fertig' : e.reason === 'aborted' ? 'abgebrochen' : 'fehler'
    // Welche Antwort endet? Die mit derselben Kennung, sonst die letzte, die noch läuft.
    const vorher = await read($, antworten)
    const ziel = vorher.find(a => a.id === e.turnId) ?? [...vorher].reverse().find(a => a.status === 'laeuft')
    await update($, antworten, liste => {
      const basis = ziel
        ? liste
        : [...liste, { ...NULL, id: e.turnId, nr: (liste[liste.length - 1]?.nr ?? 0) + 1, frage: '', modell: '', start: ende, ende: null, schritte: 0, status: 'laeuft' as const }]
      const zielId = ziel?.id ?? e.turnId
      return basis
        .map((a): Antwort => {
          if (a.id !== zielId) return a.status === 'laeuft' ? { ...a, status: 'abgebrochen', ende } : a
          // Falls die Einzelschritte nicht zu sehen waren: die Summe der Antwort nehmen.
          const ersatz = a.schritte === 0 && e.usage ? { ...zaehlerAusTurn(e.usage, false), modell: e.usage.model } : {}
          return { ...a, ...ersatz, ende, status }
        })
        .slice(-MAX_ANTWORTEN)
    })
    await update($, jetzt, () => ende)
    const fertig = (await read($, antworten)).find(a => a.id === (ziel?.id ?? e.turnId))
    if (fertig) {
      await tagAddieren($, ende, eurVon(fertig))
      if (status === 'fertig') {
        dauern = [...dauern, [Math.round((ende - fertig.start) / 1000), fertig.frage.startsWith('⚙') ? 1 : 0] as [number, number]].slice(-60)
        await $.store.set(DAUERN, dauern)
      }
      if (ende - fertig.start >= LANGE_ANTWORT && (await $.store.get(HINWEIS_AUS)) !== true) {
        void $.ui.notify(`Fertig nach ${dauer(ende - fertig.start)} · ≈ ${euro(eurVon(fertig))}`, { title: 'Claude ist fertig' }).catch(() => undefined)
      }
    }
    await lageHolen($)
    return antwort
  })

  // ---------------------------------------------------------------------------
  // Die Leiste über der Befehlszeile
  // ---------------------------------------------------------------------------
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, versteckt)) || (await $.store.get(AUS)) === true) return next(e)

    // Leisten anderer Mods (z. B. savvy-progress) bleiben darunter stehen.
    const darunter = await Promise.resolve(next(e)).catch(() => null)
    const unten = darunter && typeof darunter === 'object' && (darunter as { type?: string }).type !== 'engine' ? darunter : null

    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const liste = await read($, antworten)
    const t = await read($, jetzt)
    const l = await read($, lage)
    const zuletzt = await read($, cacheZeit)
    const bis = await read($, warmBis)
    const zu = await read($, eingeklappt)
    const frage = await read($, frageKomprimieren)
    const m = await read($, meldung)

    const start = sitzungStart || liste[0]?.start || t
    const s = summe(liste)
    // Ob Claude arbeitet, weiß die App selbst am besten.
    const laeuft = e.props.isWorking || arbeitet
    const eur = eurVon(s)
    const laufzeit = t - start
    const verlauf = liste.slice(-24).map(eurVon)
    const kontext = l?.kontext ?? 0
    const cacheRest = zuletzt ? zuletzt + CACHE_DAUER - t : 0
    const istWarm = bis > t
    const modell = [...liste].reverse().find(a => a.modell)?.modell ?? ''
    const l5 = limitVon(l, 'five_hour')
    const lw = limitVon(l, 'seven_day')
    const { p5, pw } = await prognosenHolen($, l, t)

    // Dritte Zeile: Rückmeldung eines Knopfs > Tipp > ruhiger Stand (Limit-Prognose, Warm halten).
    const meldungJetzt = m && (m.bis === 0 || m.bis > t) ? m : null
    let tipp: { text: string; farbe: string } | null = null
    if (zuletzt && !laeuft && kontext >= KONTEXT_TIPP && cacheRest <= 0) {
      tipp = {
        text: `Cache ist kalt: Die nächste Nachricht schreibt den ganzen Chat neu (≈ ${euro(neuSchreibenEur(kontext, modell))}). Komprimieren oder ein neuer Chat spart am meisten.`,
        farbe: FARBE.kalt,
      }
    } else if (kontext >= KONTEXT_GRENZE) {
      tipp = { text: `Der Chat ist sehr lang (${tokens(kontext)} Tokens): Jede Antwort liest alles neu. Komprimieren oder neuer Chat?`, farbe: FARBE.kritisch }
    } else if (zuletzt && !laeuft && !istWarm && kontext >= KONTEXT_TIPP && cacheRest > 0 && cacheRest < 10 * 60_000) {
      tipp = { text: `Cache läuft in ${Math.ceil(cacheRest / 60_000)} min ab. Weiterschreiben, „Warm halten“ – oder bewusst Pause machen.`, farbe: FARBE.achtung }
    }
    const schlimmste = [
      p5 && { name: '5 h', p: p5, woche: false },
      pw && { name: 'Woche', p: pw, woche: true },
    ]
      .filter(x => !!x)
      .sort((a, b) => RANG[b.p.stufe] - RANG[a.p.stufe])[0]
    const ruhig: { text: string; farbe: string } = {
      text: [
        istWarm ? `🔥 Warm bis ${uhrzeit(bis)}` : '',
        schlimmste ? `Limit ${schlimmste.name}: ${prognoseSatz(schlimmste.p, schlimmste.woche)}` : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Alles im grünen Bereich.',
      farbe: schlimmste ? STUFE[schlimmste.p.stufe].farbe : FARBE.gut,
    }
    const hgListe = await read($, hintergrund)
    const hgHinweis = hgListe.length
      ? {
          text: `⚙ ${hgListe.length === 1 ? 'Im Hintergrund läuft' : `${hgListe.length} Aufgaben im Hintergrund, z. B.`}: ${hgListe[0]!.was} (seit ${dauer(t - hgListe[0]!.start)})`,
          farbe: FARBE.cacheSchreiben,
        }
      : null
    const zeile3 = meldungJetzt ?? hgHinweis ?? tipp ?? ruhig

    const details = <Button key="verbrauch-details" label="Details" plain onPress={() => void fensterUmschalten($)} />
    const pfeil = <Button key="verbrauch-pfeil" label={zu ? '▸' : '▾'} plain onPress={() => void einklappenUmschalten($)} />
    const weg = <Button key="verbrauch-weg" label="✕" plain role="dismiss" onPress={() => update($, versteckt, () => true)} />
    const knopfKomprimieren = <Button key="verbrauch-komprimieren" label="Komprimieren" onPress={() => update($, frageKomprimieren, () => true)} />
    const knopfWarm = (
      <Button key="verbrauch-warm" label={istWarm ? `Warm ✓ ${dauer(bis - t)}` : 'Warm halten'} onPress={() => void warmUmschalten($)} />
    )
    const knopfJa = <Button key="verbrauch-ja" label="Ja, komprimieren" onPress={() => void komprimieren($, laeuft)} />
    const knopfNein = <Button key="verbrauch-nein" label="Abbrechen" plain onPress={() => update($, frageKomprimieren, () => false)} />
    const frageText = laeuft
      ? 'Claude arbeitet gerade – Komprimieren geht erst danach.'
      : 'Chat jetzt komprimieren? Claude fasst ihn zusammen; Einzelheiten gehen dabei verloren.'

    // Desktop & Co.: kleine Grafiken. Das Terminal hat ein leeres `Svg`, darum auch die Oberfläche prüfen.
    if (e.surface !== 'terminal' && 'Svg' in ui) {
      const { Svg } = ui
      // Breite der Leiste in Pixeln, geschätzt aus den Zeichen und mit etwas Luft,
      // damit rechts kein Knopf aus dem Bild rutscht.
      const breite = Math.max(260, Math.min(1500, (e.props.bodyColumns || 100) * 8 - 48))
      const schmal = breite < 560
      const W1 = breite - 150 // daneben: Details, Pfeil, ✕
      const W2 = breite // zweite Zeile: nur Anzeigen
      const W3 = schmal ? breite : breite - 240 // daneben: zwei Knöpfe
      const z2 = { limit5h: l5?.prozent ?? null, limitWoche: lw?.prozent ?? null, kontext, kontextGrenze: KONTEXT_GRENZE, cacheRest, cacheDauer: CACHE_DAUER, hatCache: zuletzt > 0 }
      const text3 = frage ? frageText : zeile3.text
      const farbe3 = frage ? (laeuft ? FARBE.achtung : FARBE.kritisch) : zeile3.farbe
      const knoepfe3 = frage ? (laeuft ? [knopfNein] : [knopfJa, knopfNein]) : [knopfKomprimieren, knopfWarm]
      return (
        <Box flexDirection="column" gap={1}>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Svg
              source={leisteSvg(W1, { eur, tokens: alleTokens(s), laufzeitMs: laufzeit, laeuft, verlauf, teile: aufteilungVon(liste) })}
              alt={`Verbrauch: ungefähr ${euro(eur)}, ${tokens(alleTokens(s))} Tokens, ${dauer(laufzeit)}`}
              width={W1}
              height={LEISTE_H}
            />
            {details}
            {pfeil}
            {weg}
          </Box>
          {!zu && (
            <Svg
              source={zeile2Svg(W2, z2)}
              alt={`5-Stunden-Limit ${l5 ? Math.round(l5.prozent) : '–'} %, Woche ${lw ? Math.round(lw.prozent) : '–'} %, Chat ${tokens(kontext)} Tokens, Cache ${cacheRest > 0 ? `noch ${Math.ceil(cacheRest / 60_000)} min` : 'kalt'}`}
              width={W2}
              height={ZEILE2_H}
            />
          )}
          {!zu && (
            <Box flexDirection={schmal ? 'column' : 'row'} alignItems={schmal ? 'flex-start' : 'center'} gap={1}>
              <Svg source={tippSvg(W3, text3, farbe3)} alt={text3} width={W3} height={tippHoehe(W3, text3)} />
              <Box flexDirection="row" alignItems="center" gap={1}>
                {knoepfe3}
              </Box>
            </Box>
          )}
          {unten}
        </Box>
      )
    }

    // Terminal: dieselben Zahlen als Text
    const schmal = (e.props.bodyColumns || 100) < 70
    const limitText = (name: string, x: Limit | undefined) => (
      <Text color={x ? ampel(x.prozent / 100) : undefined} dimColor={!x}>
        {name} {x ? `${Math.round(x.prozent)} %` : '–'}
      </Text>
    )
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" gap={1}>
          <Text color={laeuft ? FARBE.laeuft : FARBE.ruhig}>●</Text>
          <Text bold>Verbrauch</Text>
          {!schmal && verlauf.length > 1 && <Text color={FARBE.cacheSchreiben}>{saeulenText(verlauf.slice(-12))}</Text>}
          <Text bold>≈ {euro(eur)}</Text>
          <Text dimColor>
            {tokens(alleTokens(s))} Tokens · {dauer(laufzeit)}
          </Text>
          {details}
          {pfeil}
          {weg}
        </Box>
        {!zu && (
          <Box flexDirection="row" gap={1}>
            {!schmal && limitText('5 h', l5)}
            {!schmal && limitText('Woche', lw)}
            <Text color={ampel(kontext / KONTEXT_GRENZE, 0.5, 0.9)}>
              Chat {roehrchenText(kontext / KONTEXT_GRENZE)} {tokens(kontext)}
            </Text>
            <Text color={cacheRest > 0 ? FARBE.warm : FARBE.kalt}>Cache {zuletzt ? (cacheRest > 0 ? `${Math.ceil(cacheRest / 60_000)} min` : 'kalt') : '–'}</Text>
          </Box>
        )}
        {!zu && (
          <Box flexDirection="row" gap={1}>
            <Text color={frage ? (laeuft ? FARBE.achtung : FARBE.kritisch) : zeile3.farbe}>│ {frage ? frageText : zeile3.text}</Text>
            {frage ? (laeuft ? [knopfNein] : [knopfJa, knopfNein]) : [knopfKomprimieren, knopfWarm]}
          </Box>
        )}
        {unten}
      </Box>
    )
  })

  // ---------------------------------------------------------------------------
  // Das Fenster mit den Details (Historie)
  // ---------------------------------------------------------------------------
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    try {
      const ui = $.ui.resolve(e)
      const { Box, Text, Button } = ui
      const liste = await read($, antworten)
      // Prüfer-Kachel (Mod „Prüfer“: Gemini + Codex). Eine einzige Zeichnung im Knopf, damit sie genau so hoch ist
      // wie die anderen Kacheln; die Mod „Prüfer“ hört selbst auf diesen Knopf (ui.press), ohne Befehl im Chat.
      const SvgLogo = e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : null
      let prW = 0 // Breite der Prüfer-Kachel in Pixeln, unten passend zu den anderen gesetzt
      const kachelAntigravity = (breit: boolean, W: number) => {
        if (!antigravityDa) return null
        const pt = (x: number | null) => (x === null ? '–' : `${x} %`)
        const art = agArbeit?.art ?? null
        const wer = art === 'gemini' ? ' · Gemini arbeitet' : art === 'codex' ? ' · Codex arbeitet' : art === 'lauf' ? ' · Rechenlauf aktiv' : ''
        const alt = `Prüfer öffnen. Gemini-Limit 5 Stunden ${pt(agRest5)}, Codex-Limit 5 Stunden ${pt(cxRest5)}${wer}`
        const w = breit ? prW : W
        return (
          <Button key="verbrauch-pruefer" plain label={alt} onPress={() => {}}>
            {SvgLogo && e.surface === 'desktop' ? (
              <SvgLogo source={prKachelSvg(w, breit, agRest5, cxRest5, art)} width={w} height={breit ? KOPF_H : PR_SCHMAL_H} alt={alt} />
            ) : (
              <Text weight="semibold">
                Prüfer ↗ Gemini {pt(agRest5)} · Codex {pt(cxRest5)}
                {wer}
              </Text>
            )}
          </Button>
        )
      }
      const t = await read($, jetzt)
      const l = await read($, lage)
      const tage = tageKopie ?? (await tageLesen($))
      const start = sitzungStart || liste[0]?.start || t
      const s = summe(liste)
      const eur = eurVon(s)
      const aktiv = liste.reduce((sum, a) => sum + ((a.ende ?? t) - a.start), 0)
      // Was gerade läuft, steht groß oben; die Liste zeigt nur Fertiges.
      const laufende = liste.filter(a => a.status === 'laeuft')
      const neueste = [...liste].filter(a => a.status !== 'laeuft').reverse().slice(0, 60)
      // Grobe Zeitschätzung: Median der letzten fertigen Antworten dieser Sitzung (ab 3 Stück)
      const schaetzungFuer = (a: Antwort) => {
        const art = a.frage.startsWith('⚙') ? 1 : 0
        return schaetzeDauer(dauern.filter(x => x[1] === art).map(x => x[0])) ?? schaetzeDauer(dauern.map(x => x[0]))
      }
      const maxEur = Math.max(0, ...liste.map(eurVon))
      const heute = tage[tagVon(t)] ?? 0
      const woche = Array.from({ length: 7 }, (_, i) => tage[tagVon(t - i * 86_400_000)] ?? 0).reduce((x, y) => x + y, 0)
      const l5 = limitVon(l, 'five_hour')
      const lw = limitVon(l, 'seven_day')
      const limitText = (x: Limit | undefined) => (x ? `${Math.round(x.prozent)} %` : '–')
      const { p5, pw } = await prognosenHolen($, l, t)
      const tafeln = [
        { titel: '5-Stunden-Limit', prozent: l5?.prozent ?? null, p: p5, woche: false },
        { titel: 'Wochen-Limit', prozent: lw?.prozent ?? null, p: pw, woche: true },
      ]
      const hinweis = 'Euro-Beträge sind Schätzungen (Preisliste vom 16.11.2026). Mit Abo zahlst du nicht pro Token, es zählt das Limit. Hilfs-Agenten zählen hier nicht mit.'

      const meta = (a: Antwort): string =>
        [
          a.status === 'laeuft' ? 'läuft gerade' : vorWieLange(t - (a.ende ?? t)),
          dauer((a.ende ?? t) - a.start),
          a.modell ? modellName(a.modell) + (a.aufwand ? ` ${AUFWAND[a.aufwand] ?? a.aufwand}` : '') : '',
          `${a.schritte} ${a.schritte === 1 ? 'Anfrage' : 'Anfragen'}`,
          a.status === 'abgebrochen' ? 'abgebrochen' : a.status === 'fehler' ? 'Fehler' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      const zahlen = (a: Antwort): string =>
        `ein ${tokens(a.ein)} · aus ${tokens(a.aus)} · Cache gelesen ${tokens(a.cacheLesen)} · geschrieben ${tokens(a.cacheSchreiben)}`

      if (e.surface !== 'terminal' && 'Svg' in ui) {
        const { Svg } = ui
        const W = Math.max(260, Math.min(900, (e.props.bodyColumns || 40) * 8 - 24))
        const kopf = (titel: string, rechts = '') => (
          <Svg key={`k-${titel}`} source={ueberschriftSvg(W, titel, rechts)} alt={titel} width={W} height={UEBERSCHRIFT_H} />
        )
        const limitAlt = tafeln
          .map(x => `${x.titel} ${x.prozent === null ? 'unbekannt' : `${Math.round(x.prozent)} %`}${x.p ? `, ${prognoseSatz(x.p, x.woche)}` : ''}`)
          .join('. ')
        // Breit: Prüfer als vierte, breitere Kachel rechts daneben (gut ein Drittel, 220–340 px);
        // die drei Geld-Kacheln behalten zusammen mindestens 370 px. Zu schmal: Prüfer als flache Zeile darunter.
        const agBreit = antigravityDa && W >= 600
        prW = Math.max(220, Math.min(340, Math.round(W * 0.36), W - 8 - 370))
        const WK = agBreit ? W - prW - 8 : W
        const kacheln = (
          <Svg
            source={kachelnSvg(WK, [
              ['Diese Sitzung', `≈ ${euro(eur)}`, `${tokens(alleTokens(s))} Tokens · ${dauer(t - start)}`],
              ['Heute', `≈ ${euro(heute)}`, 'alle Sitzungen'],
              ['Letzte 7 Tage', `≈ ${euro(woche)}`, 'alle Sitzungen'],
            ])}
            alt={`Diese Sitzung ungefähr ${euro(eur)}, heute ${euro(heute)}, letzte 7 Tage ${euro(woche)}`}
            width={WK}
            height={KOPF_H}
          />
        )
        // Hintergrund-Aufgaben: nach Art getrennt (wer rechnet, wer zahlt), je Aufgabe Uhr und Schätz-Balken
        const hgAlle = await read($, hintergrund)
        const hgArten = [
          { art: 'pc', titel: 'Auf deinem PC', zusatz: 'kostet kein Limit', farbe: FARBE.cacheSchreiben },
          { art: 'gemini', titel: 'Gemini', zusatz: 'kostet Gemini-Limit', farbe: '#4f8df7' },
          { art: 'codex', titel: 'Codex (ChatGPT)', zusatz: 'kostet Codex-Limit', farbe: '#3aa57a' },
          { art: 'agent', titel: 'Claude-Hilfs-Agenten', zusatz: 'kostet Claudes Limit', farbe: FARBE.laeuft },
        ]
        const artVon = (x: Hintergrund) =>
          x.schluessel === 'agent' ? 'agent' : x.schluessel.startsWith('gemini') ? 'gemini' : x.schluessel.startsWith('codex') ? 'codex' : 'pc'
        const hgZeile = (aufg: Hintergrund, farbe: string) => {
          const sek = (t - aufg.start) / 1000
          const sch = hgSchaetzung(aufg)
          return (
            <Box key={`hg-${aufg.id}`} flexDirection="column" gap="xs">
              <Box flexDirection="row" alignItems="center" gap="sm">
                <Text wrap="truncate-end">{aufg.was}</Text>
                <Box flexGrow={1} />
                <Svg source={uhrSvg(sek, { farbe, groesse: 14 })} width={uhrBreite(sek, 14)} height={uhrHoehe(14)} alt={dauer(t - aufg.start)} />
              </Box>
              <Svg source={schaetzBalkenSvg(W - 34, sek, sch, farbe, '#8a8a8540')} width={W - 34} height={6} alt="läuft" />
              <Text size="footnote" dimColor>
                {sch ? (sek <= sch ? `geschätzt ${ungefaehr(sch)}` : `länger als sonst (${ungefaehr(sch)})`) : 'noch keine Schätzung'}
              </Text>
            </Box>
          )
        }
        const hgKarte = hgAlle.length ? (
          <Box key="hintergrund" flexDirection="column" gap="sm" padding="md" borderStyle="round" borderColor="subtle">
            <Text weight="semibold">⚙ Im Hintergrund · {hgAlle.length} {hgAlle.length === 1 ? 'Aufgabe' : 'Aufgaben'}</Text>
            {hgArten.map(g => {
              const dabei = hgAlle.filter(x => artVon(x) === g.art)
              if (!dabei.length) return null
              return (
                <Box key={`hga-${g.art}`} flexDirection="column" gap="xs">
                  <Box flexDirection="row" gap="sm" alignItems="center">
                    <Text color={g.farbe} weight="semibold">
                      {g.titel}
                    </Text>
                    <Text size="footnote" dimColor>
                      {dabei.length} · {g.zusatz}
                    </Text>
                  </Box>
                  {dabei.slice(0, 4).map(x => hgZeile(x, g.farbe))}
                  {dabei.length > 4 && <Text dimColor>… und {dabei.length - 4} weitere</Text>}
                </Box>
              )
            })}
          </Box>
        ) : null
        // Karte für jede laufende Antwort: Uhr und Balken laufen in der Grafik selbst weiter.
        const tg = await read($, taetigkeit)
        const satzAnfang = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
        const laufKarten = laufende.map(a => {
          const sek = (t - a.start) / 1000
          const schaetzung = schaetzungFuer(a)
          const schText = schaetzung
            ? sek <= schaetzung
              ? `geschätzt ${ungefaehr(schaetzung)}`
              : `länger als sonst (${ungefaehr(schaetzung)})`
            : 'noch keine Schätzung'
          return (
            <Box key={`lauf-${a.id}`} flexDirection="column" gap="sm" padding="md" borderStyle="round" borderColor={FARBE.laeuft}>
              <Box flexDirection="row" alignItems="center" gap="sm">
                <Text color={FARBE.laeuft}>●</Text>
                <Text weight="semibold">Claude arbeitet</Text>
                <Text size="footnote" dimColor>
                  {[a.modell ? modellName(a.modell) : '', a.aufwand ? AUFWAND[a.aufwand] ?? a.aufwand : ''].filter(Boolean).join(' · ')}
                </Text>
                <Box flexGrow={1} />
                <Svg source={uhrSvg(sek, { farbe: FARBE.laeuft, groesse: 18 })} width={uhrBreite(sek, 18)} height={uhrHoehe(18)} alt={dauer(t - a.start)} />
              </Box>
              {/* Groß: woran Claude gerade arbeitet (Schritt der Aufgabenliste), darunter das letzte Werkzeug. */}
              <Text weight="medium" wrap="truncate-end">
                {tg.schritt ? `${tg.von > 1 ? `Schritt ${tg.nr}/${tg.von}: ` : ''}${tg.schritt}` : tg.tun ? satzAnfang(tg.tun) : 'denkt nach …'}
              </Text>
              {tg.schritt && tg.tun ? (
                <Text size="footnote" color={FARBE.laeuft} wrap="truncate-end">
                  {satzAnfang(tg.tun)}
                </Text>
              ) : null}
              <Text size="footnote" dimColor wrap="truncate-end">
                #{a.nr} {frageSauber(a.frage) || '(ohne Text)'}
              </Text>
              <Svg source={schaetzBalkenSvg(W - 34, sek, schaetzung, FARBE.laeuft, '#8a8a8540')} width={W - 34} height={6} alt={schText} />
              <Text size="footnote" dimColor>
                {schText} · {a.schritte} {a.schritte === 1 ? 'Anfrage' : 'Anfragen'} · ≈ {euro(eurVon(a))} · {tokens(a.ein + a.aus + a.cacheLesen + a.cacheSchreiben)} Tokens
              </Text>
            </Box>
          )
        })
        return (
          <Box flexDirection="column" gap={1}>
            {laufKarten}
            {hgKarte}
            {agBreit ? (
              <Box flexDirection="row" alignItems="stretch" gap={1}>
                {kacheln}
                {kachelAntigravity(true, W)}
              </Box>
            ) : (
              kacheln
            )}
            {!agBreit && kachelAntigravity(false, W)}
            {kopf('Nutzungslimit', 'reicht es im jetzigen Tempo?')}
            <Svg source={limitsSvg(W, tafeln)} alt={limitAlt} width={W} height={limitsHoehe(W, tafeln.length)} />
            {liste.length > 0 && kopf('Wofür das Geld geht', `aktiv ${dauer(aktiv)}`)}
            {liste.length > 0 && <Svg source={anteilSvg(W, aufteilungVon(liste))} alt="Wofür das Geld geht" width={W} height={ANTEIL_H} />}
            {kopf('Antworten', String(liste.length))}
            {neueste.length === 0 && <Text dimColor>Noch keine Antwort in dieser Sitzung.</Text>}
            <Box flexDirection="column">
              {neueste.map(a => (
                <Svg
                  key={`a-${a.id}`}
                  source={antwortSvg(W, {
                    nr: a.nr,
                    frage: frageSauber(a.frage),
                    meta: meta(a),
                    zahlen: zahlen(a),
                    eur: eurVon(a),
                    maxEur,
                    status: a.status,
                    teile: aufteilungVon([a]),
                  })}
                  alt={`Antwort ${a.nr}: ungefähr ${euro(eurVon(a))}`}
                  width={W}
                  height={ANTWORT_H}
                />
              ))}
            </Box>
            {liste.length > neueste.length && <Text dimColor>… und {liste.length - neueste.length} ältere</Text>}
            <Text dimColor>{hinweis}</Text>
          </Box>
        )
      }

      // Terminal
      const platz = Math.max(1, Math.floor(((e.viewport?.rows ?? 30) - 13) / 3))
      const auf = aufteilungVon(liste)
      return (
        <Box flexDirection="column">
          <Text>
            <Text bold>≈ {euro(eur)}</Text>
            <Text dimColor>
              {'  '}
              {tokens(alleTokens(s))} Tokens · Laufzeit {dauer(t - start)}, aktiv {dauer(aktiv)}
            </Text>
          </Text>
          <Text dimColor>
            Heute ≈ {euro(heute)} · 7 Tage ≈ {euro(woche)} · Limit 5 h {limitText(l5)} · Woche {limitText(lw)}
          </Text>
          {tafeln.map(x =>
            x.p ? (
              <Text color={STUFE[x.p.stufe].farbe}>
                {x.titel}: {STUFE[x.p.stufe].name} – {prognoseSatz(x.p, x.woche)}
              </Text>
            ) : null,
          )}
          {TEILE.map(teil => (
            <Text>
              <Text color={FARBE[teil]}>■ </Text>
              {TEIL_NAME[teil]} {tokens(auf[teil].tokens)}
              <Text dimColor>
                {' '}
                · {euro(auf[teil].eur)} · {prozent(auf[teil].eur, eur)}
              </Text>
            </Text>
          ))}
          <Text> </Text>
          {neueste.length === 0 && <Text dimColor>Noch keine Antwort in dieser Sitzung.</Text>}
          {neueste.slice(0, platz).map(a => (
            <Box flexDirection="column">
              <Text wrap="truncate-end">
                <Text dimColor>#{a.nr} </Text>
                <Text bold>{frageSauber(a.frage) || '(ohne Text)'}</Text>
              </Text>
              <Text color={a.status === 'laeuft' ? FARBE.laeuft : a.status === 'fertig' ? undefined : FARBE.fehler} dimColor={a.status === 'fertig'}>
                {'   '}≈ {euro(eurVon(a))} · {meta(a)}
              </Text>
              <Text dimColor>
                {'   '}
                {zahlen(a)}
              </Text>
            </Box>
          ))}
          {liste.length > platz && <Text dimColor>… und {liste.length - Math.min(platz, neueste.length)} ältere</Text>}
          <Text dimColor>{hinweis}</Text>
        </Box>
      )
    } catch (fehler) {
      // Lieber eine kurze Meldung als ein leeres Fenster
      const { Text } = $.ui.resolve(e)
      return <Text color="warning">Verbrauch konnte nicht zeichnen: {fehler instanceof Error ? fehler.message : String(fehler)}</Text>
    }
  })
}
