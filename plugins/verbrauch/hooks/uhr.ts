// Laufende Uhr und Schätz-Balken als SVG mit CSS-Animation: zählen im Bild
// selbst weiter, ohne dass die Mod neu zeichnen oder etwas abfragen muss.
// Beim Zeichnen wird nur die bisher vergangene Zeit als negativer Versatz
// mitgegeben; jedes Neuzeichnen setzt die Uhr wieder genau richtig.

/** Uhr „m:ss“ bzw. „h:mm:ss“, zählt von `sek` an weiter. */
export const uhrSvg = (sek: number, o: { farbe: string; groesse?: number; fett?: boolean }): string => {
  const fs = o.groesse ?? 16
  const lh = Math.round(fs * 1.25)
  const zw = Math.round(fs * 0.62) // Breite einer Ziffer
  const dw = Math.round(fs * 0.34) // Breite des Doppelpunkts
  const s = Math.max(0, Math.floor(sek))
  // Minuten als ein Streifen 0–199 (rechtsbündig, kein Sprung bei 10 oder 60 Min.),
  // Sekunden als Zehner (0–5) und Einer (0–9). Ab 200 Min. feste Anzeige.
  type Streifen = { n: number; periode: number; breite: number; anker: 'end' | 'middle' }
  const teile: (Streifen | ':')[] = [
    { n: 200, periode: 12000, breite: (s >= 6000 ? 3 : 2) * zw, anker: 'end' },
    ':',
    { n: 6, periode: 60, breite: zw, anker: 'middle' },
    { n: 10, periode: 10, breite: zw, anker: 'middle' },
  ]
  let x = 0
  let css = ''
  let inhalt = ''
  teile.forEach((t, i) => {
    if (t === ':') {
      inhalt += `<text x="${x + dw / 2}" y="${fs}" font-size="${fs}" text-anchor="middle">:</text>`
      x += dw
      return
    }
    const tx = t.anker === 'end' ? x + t.breite : x + t.breite / 2
    if (s >= 12000 && t.n === 200) {
      inhalt += `<text x="${tx}" y="${fs}" font-size="${fs}" text-anchor="end">${Math.floor(s / 60)}</text>`
      x += t.breite
      return
    }
    const ziffern = Array.from({ length: t.n + 1 }, (_, k) => `<text x="${tx}" y="${fs + k * lh}" font-size="${fs}" text-anchor="${t.anker}">${k % t.n}</text>`).join('')
    const versatz = s % t.periode
    css += `.z${i}{animation:a${i} ${t.periode}s steps(${t.n}) -${versatz}s infinite}@keyframes a${i}{to{transform:translateY(-${t.n * lh}px)}}`
    inhalt += `<g clip-path="url(#c${i})"><g class="z${i}">${ziffern}</g></g><clipPath id="c${i}"><rect x="${x}" y="0" width="${t.breite}" height="${lh}"/></clipPath>`
    x += t.breite
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="${lh}" viewBox="0 0 ${x} ${lh}">` +
    `<style>text{font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-variant-numeric:tabular-nums;font-weight:${o.fett === false ? 400 : 700};fill:${o.farbe}}${css}` +
    `@media (prefers-reduced-motion: reduce){g{animation:none!important}}</style>${inhalt}</svg>`
  )
}
export const uhrBreite = (sek: number, groesse = 16): number => {
  const zw = Math.round(groesse * 0.62)
  const dw = Math.round(groesse * 0.34)
  return (Math.max(0, sek) >= 6000 ? 5 : 4) * zw + dw
}
export const uhrHoehe = (groesse = 16): number => Math.round(groesse * 1.25)

/**
 * Schätz-Balken: füllt sich von der vergangenen Zeit bis zur Schätzung gleichmäßig.
 * Ohne Schätzung ein ruhig hin- und herlaufender Streifen. Über der Schätzung voll, mit Puls.
 */
export const schaetzBalkenSvg = (W: number, sek: number, schaetzung: number | null, farbe: string, spur = '#3a3a38'): string => {
  const H = 6
  const r = H / 2
  let inhalt = `<rect x="0" y="0" width="${W}" height="${H}" rx="${r}" fill="${spur}"/>`
  let css = ''
  if (schaetzung && schaetzung > 0) {
    if (sek < schaetzung) {
      css = `.f{transform-origin:0 0;animation:f ${schaetzung}s linear -${Math.floor(sek)}s 1 forwards}@keyframes f{from{transform:scaleX(0)}to{transform:scaleX(1)}}`
      inhalt += `<rect class="f" x="0" y="0" width="${W}" height="${H}" rx="${r}" fill="${farbe}"/>`
    } else {
      css = `.f{animation:p 1.6s ease-in-out infinite}@keyframes p{50%{opacity:.45}}`
      inhalt += `<rect class="f" x="0" y="0" width="${W}" height="${H}" rx="${r}" fill="${farbe}"/>`
    }
  } else {
    // Ohne Schätzung: ruhiger, leicht pulsierender Balken (kein Hin- und Herlaufen)
    css = `.f{animation:p 2.4s ease-in-out infinite}@keyframes p{0%,100%{opacity:.25}50%{opacity:.55}}`
    inhalt += `<rect class="f" x="0" y="0" width="${W}" height="${H}" rx="${r}" fill="${farbe}"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${css}@media (prefers-reduced-motion: reduce){.f{animation:none}}</style>${inhalt}</svg>`
}

/** Grobe Schätzung: Median der letzten passenden Dauern (mindestens 3), sonst null. */
export const schaetzeDauer = (dauern: number[]): number | null => {
  const d = dauern.filter(x => x > 0).slice(-15).sort((a, b) => a - b)
  if (d.length < 3) return null
  const m = d.length % 2 ? d[(d.length - 1) / 2]! : (d[d.length / 2 - 1]! + d[d.length / 2]!) / 2
  return Math.round(m)
}
export const ungefaehr = (sek: number): string =>
  sek < 60 ? `~${Math.max(5, Math.round(sek / 5) * 5)} s` : sek < 3600 ? `~${Math.round(sek / 60)} Min.` : `~${(sek / 3600).toFixed(1).replace('.', ',')} Std.`

/** Fester Balken (z. B. Limit oder Fortschritt x von y), Anteil 0–1. */
export const festBalkenSvg = (W: number, anteil: number, farbe: string, spur = '#3a3a38'): string => {
  const H = 6
  const voll = Math.max(0, Math.min(1, anteil)) * W
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect x="0" y="0" width="${W}" height="${H}" rx="3" fill="${spur}"/>${voll > 0 ? `<rect x="0" y="0" width="${Math.max(H, voll).toFixed(1)}" height="${H}" rx="3" fill="${farbe}"/>` : ''}</svg>`
}
