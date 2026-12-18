// Prognose für die Nutzungslimits: Reicht das Limit, wenn du im selben Tempo weitermachst?
// Reine Rechnung ohne `$`.

/** Ein gespeicherter Stand: [Zeit, 5-h-Limit %, Wochen-Limit %] (null = nicht gemeldet). */
export type Messpunkt = [t: number, p5: number | null, pw: number | null]

export const FENSTER_5H = 5 * 60 * 60_000
export const FENSTER_WOCHE = 7 * 24 * 60 * 60_000

export type Stufe = 'reicht' | 'knapp' | 'voll' | 'offen'

export type Prognose = {
  /** Beginn und Ende (Zurücksetzen) des Zeitfensters. */
  start: number
  ende: number
  jetzt: number
  prozent: number
  /** Gemessene Punkte im Fenster (Zeit, %), älteste zuerst. */
  punkte: [number, number][]
  /** Tempo in Prozent je Stunde (null = noch unbekannt). */
  tempo: number | null
  /** Ob das Tempo aus den letzten Messungen stammt (sonst: Durchschnitt seit Beginn des Fensters). */
  tempoZuletzt: boolean
  /** Erwarteter Stand beim Zurücksetzen (kann über 100 liegen). */
  amEnde: number | null
  /** Wann 100 % erreicht wären (null = nicht vor dem Zurücksetzen). */
  vollUm: number | null
  stufe: Stufe
}

/**
 * Rechnet die Prognose für ein Limit.
 * Das Tempo kommt bevorzugt aus der letzten Zeit (5 h: 45 Minuten, Woche: 12 Stunden),
 * sonst aus dem Durchschnitt seit Beginn des Fensters (dort stand das Limit bei 0 %).
 */
export const prognose = (
  verlauf: readonly Messpunkt[],
  welches: 1 | 2,
  prozent: number,
  ende: number,
  fenster: number,
  jetzt: number,
): Prognose => {
  const start = ende - fenster
  const punkte: [number, number][] = verlauf
    .filter(m => m[0] >= start && m[0] <= jetzt && typeof m[welches] === 'number')
    .map(m => [m[0], m[welches] as number])
  const rueckblick = fenster === FENSTER_5H ? 45 * 60_000 : 12 * 60 * 60_000
  const stunde = 60 * 60_000

  let tempo: number | null = null
  let tempoZuletzt = false
  // 1. Tempo der letzten Zeit: ältester Punkt im Rückblick, mindestens halb so lang her.
  const frueh = punkte.find(([t]) => t >= jetzt - rueckblick)
  if (frueh && jetzt - frueh[0] >= rueckblick / 2) {
    tempo = Math.max(0, ((prozent - frueh[1]) / (jetzt - frueh[0])) * stunde)
    tempoZuletzt = true
  } else if (jetzt - start >= Math.min(rueckblick, fenster / 10)) {
    // 2. Durchschnitt seit Beginn des Fensters
    tempo = Math.max(0, (prozent / (jetzt - start)) * stunde)
  }

  const rest = Math.max(0, ende - jetzt)
  const amEnde = tempo === null ? null : prozent + (tempo * rest) / stunde
  const vollUm = tempo && tempo > 0 && amEnde !== null && amEnde >= 100 ? jetzt + ((100 - prozent) / tempo) * stunde : null
  const stufe: Stufe = prozent >= 100 ? 'voll' : amEnde === null ? 'offen' : amEnde >= 100 ? 'voll' : amEnde >= 80 ? 'knapp' : 'reicht'
  return { start, ende, jetzt, prozent, punkte, tempo, tempoZuletzt, amEnde, vollUm, stufe }
}

/** Höchstens so viele Punkte (≈ 1 je Minute über 8 Tage). */
export const MAX_PUNKTE = 12_000
const ZUSAMMEN = 60_000 // Messungen, die weniger als 1 Minute auseinander liegen, werden zu einer
const MINDESTENS_ALLE = 10 * 60_000 // ohne Änderung: alle 10 Minuten ein Punkt

/**
 * Ein Wert, so wie er in den Verlauf kommt. Innerhalb eines Zeitfensters kann ein Limit nur
 * steigen. Mehrere Chats melden aber jeder ihren eigenen, oft älteren Stand (z. B. 11 % und 8 %
 * im Wechsel). Darum gilt im selben Fenster der höhere Wert; fehlt ein Wert, bleibt der letzte.
 * `start` = Beginn des aktuellen Fensters (null = unbekannt: dann gilt ein starker Abfall als Zurücksetzen).
 */
const wertFuer = (alt: number | null, altZeit: number, neu: number | null, start: number | null): number | null => {
  if (neu === null) return start !== null && altZeit < start ? null : alt
  if (alt === null) return neu
  const gleichesFenster = start !== null ? altZeit >= start : !(neu <= alt / 2 && alt - neu >= 5)
  return gleichesFenster ? Math.max(alt, neu) : neu
}

/**
 * Neuen Messpunkt anhängen. `start5`/`startW`: Beginn des aktuellen 5-h- und Wochenfensters.
 * Kurz nacheinander gemessene Punkte werden zusammengelegt; 8 Tage bleiben.
 */
export const messpunktAnhaengen = (
  verlauf: readonly Messpunkt[],
  roh: Messpunkt,
  start5: number | null = null,
  startW: number | null = null,
): Messpunkt[] => {
  const letzter = verlauf[verlauf.length - 1]
  if (letzter && roh[0] < letzter[0]) return [...verlauf]
  const neu: Messpunkt = letzter
    ? [roh[0], wertFuer(letzter[1], letzter[0], roh[1], start5), wertFuer(letzter[2], letzter[0], roh[2], startW)]
    : roh
  const gleich = letzter && letzter[1] === neu[1] && letzter[2] === neu[2]
  if (gleich && neu[0] - letzter[0] < MINDESTENS_ALLE) return [...verlauf]
  const vorletzter = verlauf[verlauf.length - 2]
  // Zusammenlegen: der letzte Punkt ist ganz frisch und nicht der erste nach einer Pause → ersetzen
  const ersetzen = !!letzter && !!vorletzter && neu[0] - vorletzter[0] < ZUSAMMEN
  const basis = ersetzen ? verlauf.slice(0, -1) : verlauf
  const grenze = neu[0] - FENSTER_WOCHE - 24 * 60 * 60_000
  return [...basis.filter(m => m[0] >= grenze), neu].slice(-MAX_PUNKTE)
}

/** Alten Verlauf (vor Version 0.5) aufräumen: Wechselwerte mehrerer Chats glätten und ausdünnen. */
export const verlaufBereinigen = (verlauf: readonly Messpunkt[]): Messpunkt[] =>
  [...verlauf].sort((a, b) => a[0] - b[0]).reduce<Messpunkt[]>((v, m) => messpunktAnhaengen(v, m), [])
