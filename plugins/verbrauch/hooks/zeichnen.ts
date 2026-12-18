// Zeichnungen (SVG) für Leiste und Fenster, plus Zahlen-Schreibweise.
import type { Prognose, Stufe } from './prognose'
// Diese Datei kennt kein `$`: nur reine Funktionen, die Text zurückgeben.

// ---------------------------------------------------------------------------
// Farben
// ---------------------------------------------------------------------------
export const FARBE = {
  ein: '#5b9bd5', // Eingabe: blau
  aus: '#D97757', // Ausgabe: ton-orange
  cacheLesen: '#5fbf8f', // Cache lesen: grün
  cacheSchreiben: '#8f8cf4', // Cache schreiben: violett
  laeuft: '#E0A030', // Claude arbeitet gerade
  ruhig: '#5fbf8f',
  fehler: '#D85A30',
  // Anzeigen der zweiten Zeile (Ampel)
  gut: '#3fa37a',
  achtung: '#d9a12b',
  kritisch: '#d9573a',
  warm: '#f08a3c', // Cache warm
  kalt: '#6aa8d8', // Cache kalt
} as const

export type Teil = 'ein' | 'aus' | 'cacheLesen' | 'cacheSchreiben'
export const TEILE: readonly Teil[] = ['ein', 'aus', 'cacheLesen', 'cacheSchreiben']
export const TEIL_NAME: Record<Teil, string> = {
  ein: 'Eingabe',
  aus: 'Ausgabe',
  cacheLesen: 'Cache lesen',
  cacheSchreiben: 'Cache schreiben',
}

/** Tokens und Kosten (in €) je Teil. */
export type Aufteilung = Record<Teil, { tokens: number; eur: number }>

// ---------------------------------------------------------------------------
// Schreibweise (deutsch)
// ---------------------------------------------------------------------------
const komma = (s: string): string => s.replace('.', ',')

export const tokens = (n: number): string =>
  n >= 1e6 ? `${komma((n / 1e6).toFixed(1))}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${Math.round(n)}`

export const euro = (eur: number): string =>
  `${komma(eur < 10 ? eur.toFixed(2) : eur < 100 ? eur.toFixed(1) : eur.toFixed(0))} €`

export const dauer = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h >= 48) return `${Math.floor(h / 24)} Tage ${h % 24} h`
  if (h > 0) return `${h}:${String(m).padStart(2, '0')} h`
  if (m > 0) return `${m} min`
  return `${s} s`
}

export const prozent = (teil: number, ganz: number): string => (ganz > 0 ? `${Math.round((teil / ganz) * 100)} %` : '0 %')

/** Ampelfarbe für einen Anteil von 0 bis 1. */
export const ampel = (anteil: number, gelbAb = 0.6, rotAb = 0.85): string =>
  anteil >= rotAb ? FARBE.kritisch : anteil >= gelbAb ? FARBE.achtung : FARBE.gut

// ---------------------------------------------------------------------------
// SVG-Hilfen
// ---------------------------------------------------------------------------
const SCHRIFT = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"

const xml = (s: string): string =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

// Ungefähre Breite eines Zeichens in em (für Segoe UI / SF).
const zeichenBreite = (ch: string): number => {
  if (/[0-9]/.test(ch)) return 0.56
  if (/[ .,:;·'|!ilj]/.test(ch)) return 0.28
  if (/[ftrI()\[\]\-]/.test(ch)) return 0.36
  if (/[mwMW]/.test(ch)) return 0.86
  if (/[A-ZÄÖÜ€≈#%]/.test(ch)) return 0.66
  if (/[^\x00-ɏ]/.test(ch)) return 1 // Zeichen wie 📋
  return 0.54
}
export const textBreite = (s: string, groesse: number): number =>
  [...s].reduce((w, ch) => w + zeichenBreite(ch) * groesse, 0)

const kuerzen = (s: string, groesse: number, maxW: number): string => {
  if (textBreite(s, groesse) <= maxW) return s
  let out = ''
  for (const ch of s) {
    if (textBreite(`${out + ch}…`, groesse) > maxW) break
    out += ch
  }
  return `${out}…`
}

const CSS = `<style>
.t{fill:#1f1f1f}.s{fill:#5f5f5c}.m{fill:#9b9a96}.k{fill:#ebeae6}.ln{stroke:#e6e5e1}.kachel{fill:#f4f3f0}.rand{stroke:#d6d5d0}.punkt{stroke:#f4f3f0;stroke-width:2}
@media (prefers-color-scheme: dark){.t{fill:#ececec}.s{fill:#b0b0ac}.m{fill:#77776f}.k{fill:#2e2e2c}.ln{stroke:#333331}.kachel{fill:#262625}.rand{stroke:#45453f}.punkt{stroke:#262625}}
.live{animation:p 1.6s ease-in-out infinite}@keyframes p{50%{opacity:.25}}
@media (prefers-reduced-motion: reduce){.live{animation:none}}
text{font-family:${SCHRIFT};font-variant-numeric:tabular-nums}
</style>`

const svg = (W: number, H: number, inhalt: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${CSS}${inhalt}</svg>`

/** Kleine Limit-Anzeige für die Antigravity-Kachel: Prozent groß links, Balken rechts. */
export const AG_BALKEN_H = 28
export const agBalkenSvg = (W: number, rest: number | null): string => {
  // Blau wie die Mod Antigravity; nur knapp wird es gelb bzw. rot
  const farbe = rest === null ? '#77776f' : rest < 15 ? '#d9573a' : rest < 35 ? '#d9a12b' : '#4f8df7'
  const tx = 58 // Platz für „100 %“
  const bw = Math.max(20, W - tx)
  const voll = rest === null ? 0 : Math.max(0, Math.min(1, rest / 100)) * bw
  return svg(
    W,
    AG_BALKEN_H,
    `<text x="0" y="21" font-size="19" font-weight="700" fill="${farbe}">${rest === null ? '–' : `${rest} %`}</text>
<rect class="k" x="${tx}" y="12" width="${bw}" height="7" rx="3.5"/>
<rect x="${tx}" y="12" width="${voll.toFixed(1)}" height="7" rx="3.5" fill="${farbe}"/>`,
  )
}

// ---------- Prüfer-Kachel (Gemini + Codex) ----------
export type PrArt = 'gemini' | 'codex' | 'lauf'
export const PR_BLAU = '#4f8df7'
export const PR_GRUEN = '#3aa57a'
/** Gemini blau, Codex grün; knapp wird es gelb (< 35 %) bzw. rot (< 15 %). */
const prFarbe = (rest: number | null, grund: string) => (rest === null ? '#77776f' : rest < 15 ? '#d9573a' : rest < 35 ? '#d9a12b' : grund)

// Antigravity-Logo (nach dem App-Symbol nachgezeichnet) als eingebettetes Bild.
const AG_LOGO_PFAD =
  'M110,378 C150,350 170,300 190,220 C210,140 230,108 258,108 C286,108 306,140 326,220 C346,300 366,350 406,378 C416,385 410,394 398,392 C360,388 340,362 316,322 C296,290 284,262 258,262 C232,262 220,290 200,322 C176,362 156,388 118,392 C106,394 100,385 110,378 Z'
export const agLogo = (x: number, y: number, px: number): string =>
  `<svg x="${x}" y="${y}" width="${px}" height="${px}" viewBox="96 96 324 324"><defs>` +
  `<linearGradient id="pab" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#3f8cff"/><stop offset="1" stop-color="#4a8ff5"/></linearGradient>` +
  `<radialGradient id="pao" cx="300" cy="120" r="150" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff4b33"/><stop offset="0.35" stop-color="#f7952a" stop-opacity="0.95"/><stop offset="0.75" stop-color="#f7b52a" stop-opacity="0"/></radialGradient>` +
  `<radialGradient id="pag" cx="175" cy="215" r="80" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#58b85e"/><stop offset="1" stop-color="#58b85e" stop-opacity="0"/></radialGradient>` +
  `</defs><path d="${AG_LOGO_PFAD}" fill="url(#pab)"/><path d="${AG_LOGO_PFAD}" fill="url(#pag)"/><path d="${AG_LOGO_PFAD}" fill="url(#pao)"/></svg>`
/** ChatGPT-/Codex-Logo („Blüte“ aus sechs verschlungenen Gliedern), Umriss als Pfad, hier grün eingefärbt. */
export const CX_LOGO_PFAD =
  'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z'
export const cxLogo = (x: number, y: number, px: number, farbe = PR_GRUEN): string =>
  `<svg x="${x}" y="${y}" width="${px}" height="${px}" viewBox="0 0 24 24"><path d="${CX_LOGO_PFAD}" fill="${farbe}"/></svg>`

export const PR_SCHMAL_H = 40

/**
 * Die Prüfer-Kachel als eine Zeichnung (damit sie genau so hoch ist wie die anderen Kacheln).
 * breit: Kopf (Logos, „Prüfer ↗“, Punkt) und darunter je eine Zeile Gemini/Codex mit großem Balken.
 * schmal: eine flache Zeile über die ganze Breite, Gemini und Codex nebeneinander.
 */
export const prKachelSvg = (W: number, breit: boolean, gemini: number | null, codex: number | null, art: PrArt | null): string => {
  const H = breit ? KOPF_H : PR_SCHMAL_H
  const punktFarbe = art === 'codex' ? PR_GRUEN : PR_BLAU
  const punkt = (cx: number, cy: number) =>
    art ? `<circle class="live" cx="${cx}" cy="${cy}" r="4.5" fill="${punktFarbe}"/>` : ''
  // Beide Logos gleich groß; das, was gerade arbeitet, steht vorne.
  const logos = (x: number, y: number, px: number) =>
    art === 'codex' ? cxLogo(x, y, px) + agLogo(x + px + 4, y, px) : agLogo(x, y, px) + cxLogo(x + px + 4, y, px)
  const zeile = (x: number, y: number, w: number, name: string, rest: number | null, grund: string, nameW: number) => {
    const f = prFarbe(rest, grund)
    const px = x + nameW + 44
    const bw = Math.max(16, x + w - px)
    const voll = rest === null ? 0 : Math.max(0, Math.min(1, rest / 100)) * bw
    return `<text class="s" x="${x}" y="${y + 5}" font-size="12">${name}</text>
<text x="${px - 6}" y="${y + 5}" font-size="13.5" font-weight="700" text-anchor="end" fill="${f}">${rest === null ? '–' : `${rest} %`}</text>
<rect class="k" x="${px}" y="${y - 4}" width="${bw}" height="9" rx="4.5"/>
<rect x="${px}" y="${y - 4}" width="${voll.toFixed(1)}" height="9" rx="4.5" fill="${f}"/>`
  }
  const grund = `<rect class="kachel" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10"/><rect class="rand" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" fill="none"/>`
  if (breit) {
    return svg(
      W,
      H,
      `${grund}${logos(11, 7, 18)}
<text class="t" x="57" y="21" font-size="13.5" font-weight="700">Prüfer ↗</text>${punkt(W - 15, 16)}
${zeile(12, 40, W - 24, 'Gemini', gemini, PR_BLAU, 46)}
${zeile(12, 58, W - 24, 'Codex', codex, PR_GRUEN, 46)}`,
    )
  }
  const links = 136 // Logos + „Prüfer ↗“
  const rechtsPunkt = art ? 22 : 0
  const halb = (W - links - 12 - rechtsPunkt - 16) / 2
  return svg(
    W,
    H,
    `${grund}${logos(10, 11, 18)}
<text class="t" x="56" y="25" font-size="13.5" font-weight="700">Prüfer ↗</text>
${zeile(links, 20, halb, 'Gemini', gemini, PR_BLAU, 44)}
${zeile(links + halb + 16, 20, halb, 'Codex', codex, PR_GRUEN, 38)}${punkt(W - 15, 20)}`,
  )
}

// Jede Zeichnung bekommt eigene Kennungen, falls mehrere auf einer Seite stehen.
let kennung = 0

/** Ein dünner Balken aus farbigen Abschnitten (Anteile an den Kosten), mit runden Enden. */
const teilBalken = (x: number, y: number, w: number, h: number, teile: Aufteilung, name: string, voll = w): string => {
  kennung = (kennung + 1) % 1_000_000
  const id = `vb-${name}-${kennung}`
  const summe = TEILE.reduce((s, t) => s + teile[t].eur, 0)
  const r = h / 2
  let rest = `<rect class="k" x="${x}" y="${y}" width="${voll}" height="${h}" rx="${r}"/>`
  if (summe <= 0 || w <= 0) return rest
  let pos = x
  const stuecke = TEILE.map(t => {
    const breite = (teile[t].eur / summe) * w
    const s = breite > 0.3 ? `<rect x="${pos.toFixed(1)}" y="${y}" width="${breite.toFixed(1)}" height="${h}" fill="${FARBE[t]}"/>` : ''
    pos += breite
    return s
  }).join('')
  rest += `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${Math.max(h, w).toFixed(1)}" height="${h}" rx="${r}"/></clipPath><g clip-path="url(#${id})">${stuecke}</g>`
  return rest
}

/**
 * Eine Anzeige (zweite Zeile): Name, ein Röhrchen mit Rand und Füllung in einer
 * Farbe, daneben der Wert. Bewusst anders als der dünne bunte Kostenbalken.
 */
const anzeige = (x: number, w: number, mitte: number, name: string, wert: string, anteil: number, farbe: string, blinkt = false): string => {
  const nameW = textBreite(name, 12) + 8
  const wertW = textBreite(wert, 12.5) + 8
  const rw = Math.max(16, w - nameW - wertW)
  const rx = x + nameW
  const h = 9
  const y = mitte - h / 2
  const fuell = Math.max(0, Math.min(1, anteil)) * rw
  return `<text class="s" x="${x}" y="${mitte + 4.3}" font-size="12">${xml(name)}</text>
<rect class="k" x="${rx.toFixed(1)}" y="${y}" width="${rw.toFixed(1)}" height="${h}" rx="3"/>
${fuell > 0.5 ? `<rect${blinkt ? ' class="live"' : ''} x="${rx.toFixed(1)}" y="${y}" width="${Math.max(3, fuell).toFixed(1)}" height="${h}" rx="3" fill="${farbe}"/>` : ''}
<rect class="rand" x="${(rx + 0.5).toFixed(1)}" y="${y + 0.5}" width="${(rw - 1).toFixed(1)}" height="${h - 1}" rx="2.5" fill="none"/>
<text x="${(rx + rw + 6).toFixed(1)}" y="${mitte + 4.5}" font-size="12.5" font-weight="600" fill="${farbe}">${xml(wert)}</text>`
}

// ---------------------------------------------------------------------------
// Die Leiste über der Befehlszeile – Zeile 1: Kosten
// ---------------------------------------------------------------------------
export const LEISTE_H = 26

export type LeistenDaten = {
  eur: number
  tokens: number
  laufzeitMs: number
  laeuft: boolean
  /** Kosten (€) der letzten Antworten, älteste zuerst. */
  verlauf: readonly number[]
  teile: Aufteilung
}

export const leisteSvg = (W: number, d: LeistenDaten): string => {
  const mitte = LEISTE_H / 2
  const punktFarbe = d.laeuft ? FARBE.laeuft : FARBE.ruhig
  const schmal = W < 420
  let inhalt = `<circle${d.laeuft ? ' class="live"' : ''} cx="5" cy="${mitte}" r="4.5" fill="${punktFarbe}"/>`
  let x = 16
  if (!schmal) {
    inhalt += `<text class="t" x="${x}" y="${mitte + 4.8}" font-size="13.5" font-weight="600">Verbrauch</text>`
    x += textBreite('Verbrauch', 13.5) + 12
  }

  // Zahlen rechts
  const kosten = `≈ ${euro(d.eur)}`
  const neben = schmal ? dauer(d.laufzeitMs) : `${tokens(d.tokens)} Tokens · ${dauer(d.laufzeitMs)}`
  const zahlenW = textBreite(kosten, 14) + 12 + textBreite(neben, 13)
  inhalt += `<text x="${W}" y="${mitte + 5}" text-anchor="end"><tspan class="t" font-size="14" font-weight="700">${xml(kosten)}</tspan><tspan class="s" font-size="13" dx="12">${xml(neben)}</tspan></text>`

  // Säulen: Kosten der letzten Antworten (nur, wenn daneben noch Platz für den Balken bleibt)
  const frei = W - x - zahlenW - 14
  const saeulenPlatz = Math.min(24, Math.floor(Math.max(0, frei - 60) / 2 / 6))
  const saeulen = saeulenPlatz > 0 ? d.verlauf.slice(-saeulenPlatz) : []
  if (saeulen.length > 0) {
    const hoch = Math.max(...saeulen, 1e-9)
    const unten = mitte + 9
    saeulen.forEach((v, i) => {
      const h = Math.max(2, (v / hoch) * 18)
      const istLetzte = i === saeulen.length - 1
      inhalt += `<rect${istLetzte ? '' : ' class="m"'} x="${x + i * 6}" y="${(unten - h).toFixed(1)}" width="4" height="${h.toFixed(1)}" rx="1"${istLetzte ? ` fill="${punktFarbe}"` : ''}/>`
    })
    x += saeulen.length * 6 + 8
  }

  // Dünner bunter Balken: wofür das Geld ging
  const balkenW = W - x - zahlenW - 14
  if (balkenW >= 40) inhalt += teilBalken(x, mitte - 3, balkenW, 6, d.teile, 'lb')

  return svg(W, LEISTE_H, inhalt)
}

// ---------------------------------------------------------------------------
// Zeile 2: Limits, Chat-Länge, Cache
// ---------------------------------------------------------------------------
export type Zeile2Daten = {
  /** 5-Stunden- und Wochen-Limit in Prozent, null = keine Meldung. */
  limit5h: number | null
  limitWoche: number | null
  /** Länge des Chats in Tokens und die Grenze, ab der komprimieren sich lohnt. */
  kontext: number
  kontextGrenze: number
  /** Restzeit des Caches in ms (<= 0: kalt), Gesamtdauer des Caches in ms. */
  cacheRest: number
  cacheDauer: number
  /** Gibt es überhaupt schon einen Cache (mindestens eine Antwort)? */
  hatCache: boolean
}

export const ZEILE2_H = 24

export const zeile2Svg = (W: number, d: Zeile2Daten): string => {
  const mitte = ZEILE2_H / 2
  const teile: string[] = []
  // Welche Anzeigen passen hin (je mindestens 118 px)? Wichtigste zuerst: Chat, Cache, 5 h, Woche.
  const abstand = 16
  const anzahl = Math.max(1, Math.min(4, Math.floor((W + abstand) / (118 + abstand))))
  const w = (W - abstand * (anzahl - 1)) / anzahl
  const plaetze: [string, string, number, string, boolean][] = []

  const limit = (name: string, p: number | null): [string, string, number, string, boolean] =>
    p === null ? [name, '–', 0, FARBE.gut, false] : [name, `${Math.round(p)} %`, p / 100, ampel(p / 100), false]

  if (anzahl >= 3) plaetze.push(limit('5 h', d.limit5h))
  if (anzahl >= 4) plaetze.push(limit('Woche', d.limitWoche))
  const chatAnteil = d.kontext / d.kontextGrenze
  plaetze.push(['Chat', tokens(d.kontext), chatAnteil, ampel(chatAnteil, 0.5, 0.9), false])
  if (anzahl < 2) {
    // Nur Platz für eine Anzeige
  } else if (!d.hatCache) plaetze.push(['Cache', '–', 0, FARBE.kalt, false])
  else if (d.cacheRest > 0)
    plaetze.push(['Cache', `${Math.ceil(d.cacheRest / 60_000)} min`, d.cacheRest / d.cacheDauer, d.cacheRest < 10 * 60_000 ? FARBE.achtung : FARBE.warm, false])
  else plaetze.push(['Cache', 'kalt', 1, FARBE.kalt, false])

  plaetze.forEach(([name, wert, anteil, farbe, blinkt], i) => {
    teile.push(anzeige(i * (w + abstand), w, mitte, name, wert, anteil, farbe, blinkt))
  })
  return svg(W, ZEILE2_H, teile.join(''))
}

/** Bricht einen Text in höchstens zwei Zeilen um (die zweite wird nötigenfalls gekürzt). */
const umbrechen = (text: string, groesse: number, maxW: number): string[] => {
  if (textBreite(text, groesse) <= maxW) return [text]
  const woerter = text.split(' ')
  let erste = ''
  let i = 0
  for (; i < woerter.length; i++) {
    const probe = erste ? `${erste} ${woerter[i]}` : (woerter[i] ?? '')
    if (textBreite(probe, groesse) > maxW) break
    erste = probe
  }
  if (!erste) return [kuerzen(text, groesse, maxW)]
  return [erste, kuerzen(woerter.slice(i).join(' '), groesse, maxW)]
}

/** Höhe eines Tipps: eine oder zwei Zeilen. */
export const tippHoehe = (W: number, text: string): number => (umbrechen(text, 12.5, W - 20).length > 1 ? 38 : 23)

/** Ein Tipp in eigener Zeile, z. B. "Jetzt komprimieren spart am meisten". */
export const tippSvg = (W: number, text: string, farbe: string): string => {
  const zeilen = umbrechen(text, 12.5, W - 20)
  const h = tippHoehe(W, text)
  return svg(
    W,
    h,
    `<rect x="0" y="1" width="${W}" height="${h - 2}" rx="7" fill="${farbe}" fill-opacity="0.11"/>
<rect x="0" y="1" width="4" height="${h - 2}" rx="2" fill="${farbe}"/>
${zeilen.map((z, i) => `<text class="t" x="12" y="${16 + i * 16}" font-size="12.5">${xml(z)}</text>`).join('')}`,
  )
}

// ---------------------------------------------------------------------------
// Das Fenster
// ---------------------------------------------------------------------------
export const KOPF_H = 70

export const kachelnSvg = (W: number, kacheln: readonly [titel: string, wert: string, klein?: string][]): string => {
  const abstand = 8
  const n = kacheln.length
  const kw = (W - abstand * (n - 1)) / n
  return svg(
    W,
    KOPF_H,
    kacheln
      .map(([titel, wert, klein], i) => {
        const kx = i * (kw + abstand)
        return `<rect class="kachel" x="${kx.toFixed(1)}" y="0" width="${kw.toFixed(1)}" height="${KOPF_H}" rx="10"/>
<text class="s" x="${(kx + 12).toFixed(1)}" y="20" font-size="12">${xml(kuerzen(titel, 12, kw - 22))}</text>
<text class="t" x="${(kx + 12).toFixed(1)}" y="43" font-size="19" font-weight="700">${xml(kuerzen(wert, 19, kw - 22))}</text>
${klein ? `<text class="m" x="${(kx + 12).toFixed(1)}" y="60" font-size="11.5">${xml(kuerzen(klein, 11.5, kw - 22))}</text>` : ''}`
      })
      .join(''),
  )
}

export const UEBERSCHRIFT_H = 30

/** Überschrift eines Abschnitts im Fenster, rechts ein leiser Zusatz. */
export const ueberschriftSvg = (W: number, titel: string, rechts = ''): string =>
  svg(
    W,
    UEBERSCHRIFT_H,
    `<text class="t" x="0" y="20" font-size="15.5" font-weight="700">${xml(titel)}</text>
${rechts ? `<text class="m" x="${W}" y="20" font-size="12" text-anchor="end">${xml(kuerzen(rechts, 12, W - textBreite(titel, 15.5) - 20))}</text>` : ''}
<line class="ln" x1="0" y1="${UEBERSCHRIFT_H - 1}" x2="${W}" y2="${UEBERSCHRIFT_H - 1}"/>`,
  )

export const ANTEIL_H = 116

export const anteilSvg = (W: number, teile: Aufteilung): string => {
  const summe = TEILE.reduce((s, t) => s + teile[t].eur, 0)
  let inhalt = teilBalken(0, 2, W, 10, teile, 'ab')
  const tokX = 18 + Math.max(...TEILE.map(t => textBreite(TEIL_NAME[t], 13.5))) + 12
  TEILE.forEach((t, i) => {
    const sy = 38 + i * 23
    inhalt += `<rect x="0" y="${sy - 10}" width="11" height="11" rx="3" fill="${FARBE[t]}"/>
<text class="t" x="18" y="${sy}" font-size="13.5">${TEIL_NAME[t]}</text>
<text class="s" x="${tokX.toFixed(1)}" y="${sy}" font-size="13">${tokens(teile[t].tokens)} Tokens</text>
<text x="${W}" y="${sy}" font-size="13.5" text-anchor="end"><tspan class="t" font-weight="600">${xml(euro(teile[t].eur))}</tspan><tspan class="s" dx="7">${xml(prozent(teile[t].eur, summe))}</tspan></text>`
  })
  return svg(W, ANTEIL_H, inhalt)
}

export const ANTWORT_H = 78

export type AntwortDaten = {
  nr: number
  frage: string
  meta: string
  zahlen: string
  eur: number
  maxEur: number
  status: 'laeuft' | 'fertig' | 'abgebrochen' | 'fehler'
  teile: Aufteilung
}

export const antwortSvg = (W: number, a: AntwortDaten): string => {
  const kosten = `≈ ${euro(a.eur)}`
  const kostenW = textBreite(kosten, 15) + 4
  const titel = a.frage || '(ohne Text)'
  const farbe = a.status === 'laeuft' ? FARBE.laeuft : a.status === 'fertig' ? '' : FARBE.fehler
  const nr = `#${a.nr}`
  const nrW = textBreite(nr, 13.5) + 8
  const balkenW = a.maxEur > 0 ? Math.max(6, (a.eur / a.maxEur) * W) : 6
  return svg(
    W,
    ANTWORT_H,
    `<text class="m" x="0" y="20" font-size="13.5" font-weight="600">${nr}</text>
<text class="t" x="${nrW}" y="20" font-size="15" font-weight="600">${xml(kuerzen(titel, 15, W - nrW - kostenW - 24))}</text>
${a.status === 'laeuft' ? `<circle class="live" cx="${W - kostenW - 11}" cy="15" r="4" fill="${FARBE.laeuft}"/>` : ''}
<text class="t" x="${W}" y="20" font-size="15" font-weight="700" text-anchor="end">${xml(kosten)}</text>
<text x="0" y="40" font-size="13"${farbe ? ` fill="${farbe}"` : ' class="s"'}>${xml(kuerzen(a.meta, 13, W))}</text>
<text class="s" x="0" y="58" font-size="12.5">${xml(kuerzen(a.zahlen, 12.5, W))}</text>
${teilBalken(0, 66, balkenW, 5, a.teile, `b${a.nr}`, W)}
<line class="ln" x1="0" y1="${ANTWORT_H - 0.5}" x2="${W}" y2="${ANTWORT_H - 0.5}"/>`,
  )
}

// ---------------------------------------------------------------------------
// Nutzungslimits: Verlauf und Prognose
// ---------------------------------------------------------------------------
const WOCHENTAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const zwei = (n: number): string => String(n).padStart(2, '0')
/** Uhrzeit (Ortszeit), bei der Woche mit Wochentag: "14:05" oder "Mo 14:05". */
export const uhrzeit = (ms: number, mitTag = false): string => {
  const d = new Date(ms)
  const u = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`
  return mitTag ? `${WOCHENTAG[d.getDay()]} ${u}` : u
}

export const STUFE: Record<Stufe, { name: string; farbe: string }> = {
  reicht: { name: 'Reicht', farbe: FARBE.gut },
  knapp: { name: 'Wird knapp', farbe: FARBE.achtung },
  voll: { name: 'Wird voll', farbe: FARBE.kritisch },
  offen: { name: 'Noch offen', farbe: '#9b9a96' },
}

/** Ein Satz zur Prognose, z. B. "Im jetzigen Tempo ≈ 64 % beim Zurücksetzen". */
export const prognoseSatz = (p: Prognose, mitTag: boolean): string => {
  if (p.prozent >= 100) return `Aufgebraucht · wieder frei ${uhrzeit(p.ende, mitTag)}`
  if (p.amEnde === null) return 'Noch zu wenig Daten für eine Prognose'
  if (p.vollUm !== null) {
    const frueh = p.ende - p.vollUm
    const grob = frueh >= 2 * 3_600_000 ? `${Math.round(frueh / 3_600_000)} h` : dauer(frueh)
    return `Im jetzigen Tempo voll um ${uhrzeit(p.vollUm, mitTag)} – ${grob} zu früh`
  }
  return `Im jetzigen Tempo ≈ ${Math.round(p.amEnde)} % beim Zurücksetzen`
}

export type LimitTafel = { titel: string; prozent: number | null; p: Prognose | null; woche: boolean }

export const LIMIT_H = 210
const limitNebeneinander = (W: number): boolean => W >= 600
export const limitsHoehe = (W: number, n: number): number => (limitNebeneinander(W) ? LIMIT_H : n * LIMIT_H + (n - 1) * 10)

const tafel = (ox: number, oy: number, P: number, d: LimitTafel): string => {
  const farbe = d.prozent === null ? '#9b9a96' : ampel(d.prozent / 100)
  const pad = 14
  let o = `<rect class="kachel" x="${ox}" y="${oy}" width="${P}" height="${LIMIT_H}" rx="12"/>`
  const wert = d.prozent === null ? '–' : `${Math.round(d.prozent)} %`
  o += `<text class="t" x="${ox + pad}" y="${oy + 24}" font-size="14" font-weight="600">${xml(d.titel)}</text>`
  o += `<text x="${ox + P - pad}" y="${oy + 27}" font-size="22" font-weight="700" text-anchor="end" fill="${farbe}">${xml(wert)}</text>`
  const p = d.p
  if (!p) {
    o += `<text class="s" x="${ox + pad}" y="${oy + 44}" font-size="12">Claude Code meldet für dieses Limit keine Zeit.</text>`
    return o
  }
  const tempo = p.tempo === null ? '' : ` · ${p.tempo < 10 ? komma(p.tempo.toFixed(1)) : Math.round(p.tempo)} % pro Stunde`
  o += `<text class="s" x="${ox + pad}" y="${oy + 44}" font-size="12">${xml(kuerzen(`wieder frei ${uhrzeit(p.ende, d.woche)} (in ${dauer(p.ende - p.jetzt)})${tempo}`, 12, P - 2 * pad - 54))}</text>`

  // Diagramm
  const x0 = ox + pad + 26
  const x1 = ox + P - pad
  const oben = oy + 62
  const unten = oy + 140
  const zx = (t: number): number => x0 + ((t - p.start) / (p.ende - p.start)) * (x1 - x0)
  const zy = (v: number): number => unten - (Math.min(Math.max(v, 0), 108) / 100) * (unten - oben - 6)
  const jx = zx(p.jetzt)
  // Zukunft leicht hinterlegt
  o += `<rect class="k" x="${jx.toFixed(1)}" y="${oben - 6}" width="${Math.max(0, x1 - jx).toFixed(1)}" height="${unten - oben + 6}" fill-opacity="0.6"/>`
  // Raster: 0, 50, 100 %
  for (const v of [0, 50]) {
    o += `<line class="ln" x1="${x0}" x2="${x1}" y1="${zy(v).toFixed(1)}" y2="${zy(v).toFixed(1)}"/>`
    o += `<text class="m" x="${x0 - 6}" y="${(zy(v) + 3.5).toFixed(1)}" font-size="10" text-anchor="end">${v}</text>`
  }
  o += `<line x1="${x0}" x2="${x1}" y1="${zy(100).toFixed(1)}" y2="${zy(100).toFixed(1)}" stroke="${FARBE.kritisch}" stroke-opacity="0.7" stroke-dasharray="3 3"/>`
  o += `<text x="${x0 - 6}" y="${(zy(100) + 3.5).toFixed(1)}" font-size="10" text-anchor="end" fill="${FARBE.kritisch}">100</text>`

  // Gemessener Verlauf (vor der ersten Messung angenommen: Start bei 0 %)
  const gemessen: [number, number][] = [...p.punkte.filter(([t]) => t < p.jetzt - 1000), [p.jetzt, p.prozent]]
  const erster = gemessen[0] ?? [p.jetzt, p.prozent]
  if (erster[0] - p.start > 60_000) {
    o += `<line x1="${zx(p.start).toFixed(1)}" y1="${zy(0).toFixed(1)}" x2="${zx(erster[0]).toFixed(1)}" y2="${zy(erster[1]).toFixed(1)}" stroke="#9b9a96" stroke-width="1.5" stroke-dasharray="1.5 3"/>`
  }
  const linie = gemessen.map(([t, v]) => `${zx(t).toFixed(1)},${zy(v).toFixed(1)}`).join(' ')
  if (gemessen.length > 1) {
    o += `<polygon points="${zx(erster[0]).toFixed(1)},${zy(0).toFixed(1)} ${linie} ${jx.toFixed(1)},${zy(0).toFixed(1)}" fill="${farbe}" fill-opacity="0.16"/>`
    o += `<polyline points="${linie}" fill="none" stroke="${farbe}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
  }
  // Prognose gestrichelt
  const st = STUFE[p.stufe]
  if (p.amEnde !== null && p.prozent < 100) {
    const bis = p.vollUm ?? p.ende
    const bisWert = p.vollUm !== null ? 100 : p.amEnde
    o += `<line x1="${jx.toFixed(1)}" y1="${zy(p.prozent).toFixed(1)}" x2="${zx(bis).toFixed(1)}" y2="${zy(bisWert).toFixed(1)}" stroke="${st.farbe}" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>`
    if (p.vollUm !== null) {
      const vx = zx(p.vollUm)
      const label = `voll ${uhrzeit(p.vollUm, d.woche)}`
      const lx = Math.max(x0 + textBreite(label, 11) / 2, Math.min(vx, x1 - textBreite(label, 11) / 2))
      o += `<circle cx="${vx.toFixed(1)}" cy="${zy(100).toFixed(1)}" r="4" fill="${FARBE.kritisch}"/>`
      o += `<text x="${lx.toFixed(1)}" y="${(zy(100) - 8).toFixed(1)}" font-size="11" font-weight="600" text-anchor="middle" fill="${FARBE.kritisch}">${label}</text>`
    } else {
      o += `<circle cx="${zx(p.ende).toFixed(1)}" cy="${zy(p.amEnde).toFixed(1)}" r="3" fill="${st.farbe}"/>`
    }
  }
  // Jetzt
  o += `<line x1="${jx.toFixed(1)}" x2="${jx.toFixed(1)}" y1="${oben - 6}" y2="${unten}" stroke="${farbe}" stroke-opacity="0.45"/>`
  o += `<circle cx="${jx.toFixed(1)}" cy="${zy(p.prozent).toFixed(1)}" r="4.5" fill="${farbe}" class="punkt"/>`
  // Zeitachse
  const ay = unten + 15
  o += `<text class="m" x="${x0}" y="${ay}" font-size="10.5">${uhrzeit(p.start, d.woche)}</text>`
  o += `<text class="m" x="${x1}" y="${ay}" font-size="10.5" text-anchor="end">${uhrzeit(p.ende, d.woche)}</text>`
  if (jx - x0 > 56 && x1 - jx > 56) o += `<text class="s" x="${jx.toFixed(1)}" y="${ay}" font-size="10.5" font-weight="600" text-anchor="middle">jetzt</text>`

  // Urteil
  const satz = prognoseSatz(p, d.woche)
  const pillW = textBreite(st.name, 12) + 20
  const py = oy + LIMIT_H - 46
  o += `<rect x="${ox + pad}" y="${py}" width="${pillW.toFixed(1)}" height="22" rx="11" fill="${st.farbe}" fill-opacity="0.16"/>`
  o += `<text x="${(ox + pad + pillW / 2).toFixed(1)}" y="${py + 15}" font-size="12" font-weight="700" text-anchor="middle" fill="${st.farbe}">${xml(st.name)}</text>`
  umbrechen(satz, 12.5, P - 2 * pad - pillW - 9).forEach((zeile, i) => {
    o += `<text class="t" x="${(ox + pad + pillW + 9).toFixed(1)}" y="${py + 15 + i * 17}" font-size="12.5">${xml(zeile)}</text>`
  })
  return o
}

/** Zwei Tafeln (5 h und Woche) mit Verlauf und Prognose; breit nebeneinander, schmal untereinander. */
export const limitsSvg = (W: number, tafeln: readonly LimitTafel[]): string => {
  const neben = limitNebeneinander(W)
  const abstand = 10
  const P = neben ? (W - abstand * (tafeln.length - 1)) / tafeln.length : W
  const inhalt = tafeln.map((d, i) => (neben ? tafel(i * (P + abstand), 0, P, d) : tafel(0, i * (LIMIT_H + abstand), P, d))).join('')
  return svg(W, limitsHoehe(W, tafeln.length), inhalt)
}

// ---------------------------------------------------------------------------
// Terminal: kleine Säulen und Röhrchen aus Blockzeichen
// ---------------------------------------------------------------------------
export const saeulenText = (werte: readonly number[]): string => {
  const z = '▁▂▃▄▅▆▇█'
  const hoch = Math.max(...werte, 1e-9)
  return werte.map(v => z[Math.min(7, Math.round((v / hoch) * 7))] ?? '▁').join('')
}

export const roehrchenText = (anteil: number, breite = 6): string => {
  const voll = Math.round(Math.max(0, Math.min(1, anteil)) * breite)
  return '▰'.repeat(voll) + '▱'.repeat(breite - voll)
}
