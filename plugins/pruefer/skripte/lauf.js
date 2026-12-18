#!/usr/bin/env node
// lauf.js – startet einen Rechenlauf und meldet seinen Stand für die Mod
// "gemini-anzeige". Der Lauf selbst bleibt unverändert, die Ausgabe geht
// wie gewohnt durch (und auf Wunsch zusätzlich in eine Log-Datei).
//
// Aufruf (Claude startet es mit run_in_background):
//   node ~/.claude/gemini-frage/lauf.js --titel "Messung 2b" \
//     [--dauer 30] [--log messung2b_log.txt] -- node messung2b.js …
//
// Erkennt in der Ausgabe: Zeilen mit "STAND" (aktueller Schritt), "WARNUNG"
// (gezählt), "x/y" bzw. "x von y" (Fortschritt) und "NN %".

'use strict'
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

// Daten immer in ~/.claude/gemini-frage (dort liest sie die Mod „Prüfer“), egal von wo das Skript startet.
const BASIS = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(require('os').homedir(), '.claude'), 'gemini-frage')
try { fs.mkdirSync(BASIS, { recursive: true }) } catch {}
const ORDNER = path.join(BASIS, 'rechenlaeufe')
const VERLAUF = path.join(BASIS, 'rechenverlauf.jsonl')

const a = process.argv.slice(2)
const trenner = a.indexOf('--')
if (trenner < 0 || trenner === a.length - 1) {
  process.stderr.write('lauf.js: Befehl fehlt. Beispiel: node lauf.js --titel "Messung" -- node messung.js\n')
  process.exit(2)
}
const o = {}
for (let i = 0; i < trenner; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = a[++i]
const befehl = a.slice(trenner + 1)

const zwei = n => String(n).padStart(2, '0')
const jetzt = new Date()
const id = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}-${zwei(jetzt.getHours())}${zwei(jetzt.getMinutes())}${zwei(jetzt.getSeconds())}-${process.pid}`
const titel = (o.titel || path.basename(befehl[befehl.length - 1] || befehl[0])).slice(0, 80)

fs.mkdirSync(ORDNER, { recursive: true })
const datei = path.join(ORDNER, id + '.json')
const stand = {
  id, titel, befehl: befehl.join(' ').slice(0, 300), ordner: process.cwd(),
  start: jetzt.getTime(), lebt: jetzt.getTime(),
  dauerSchaetzung: o.dauer ? Number(o.dauer) : null,
  schritt: 'startet', letzteZeile: '', warnungen: 0, letzteWarnung: '',
  fortschritt: null, log: o.log ? path.resolve(o.log) : null,
}
let zuletzt = 0
let wartet = null
function schreibe(sofort) {
  stand.lebt = Date.now()
  const los = () => {
    wartet = null
    zuletzt = Date.now()
    try { fs.writeFileSync(datei + '.tmp', JSON.stringify(stand)); fs.renameSync(datei + '.tmp', datei) } catch {}
  }
  if (sofort) { if (wartet) clearTimeout(wartet); return los() }
  if (wartet) return
  wartet = setTimeout(los, Math.max(0, 2000 - (Date.now() - zuletzt))) // höchstens alle 2 s
}
schreibe(true)
const herz = setInterval(() => schreibe(false), 10000)

const log = stand.log ? fs.createWriteStream(stand.log, { flags: 'a' }) : null
const kurz = s => s.replace(/\s+/g, ' ').trim()

function zeile(z) {
  const t = kurz(z)
  if (!t) return
  stand.letzteZeile = t.slice(0, 160)
  if (/WARNUNG/i.test(t)) { stand.warnungen++; stand.letzteWarnung = t.slice(0, 160) }
  if (/^STAND\b|^SCHRITT\b/i.test(t)) stand.schritt = t.replace(/^STAND\s*[\d.,]*\s*Min\.?:?\s*/i, '').slice(0, 120) || t.slice(0, 120)
  const f = t.match(/(\d+)\s*(?:\/|von)\s*(\d+)(?!\d)/)
  if (f && Number(f[2]) > 0 && Number(f[1]) <= Number(f[2])) stand.fortschritt = { n: Number(f[1]), von: Number(f[2]) }
  else {
    const p = t.match(/(\d{1,3}(?:[.,]\d+)?)\s*%\s*(?:fertig|erledigt|geschafft)/i)
    if (p) stand.fortschritt = { n: parseFloat(p[1].replace(',', '.')), von: 100 }
  }
  schreibe(false)
}

const kind = spawn(befehl[0], befehl.slice(1), { stdio: ['inherit', 'pipe', 'pipe'], windowsHide: true })
function strom(quelle, ziel) {
  let rest = ''
  quelle.setEncoding('utf8')
  quelle.on('data', d => {
    ziel.write(d)
    if (log) log.write(d)
    rest += d
    let i
    while ((i = rest.indexOf('\n')) >= 0) { zeile(rest.slice(0, i)); rest = rest.slice(i + 1) }
  })
  quelle.on('end', () => { if (rest) zeile(rest) })
}
strom(kind.stdout, process.stdout)
strom(kind.stderr, process.stderr)

let beendet = false
function ende(code, art, grund) {
  if (beendet) return
  beendet = true
  clearInterval(herz)
  if (wartet) clearTimeout(wartet)
  const eintrag = {
    id, titel, start: stand.start, ende: Date.now(),
    dauer: Math.round((Date.now() - stand.start) / 1000),
    ergebnis: art, grund: grund || '', code, warnungen: stand.warnungen,
    letzteWarnung: stand.letzteWarnung, log: stand.log,
  }
  try { fs.appendFileSync(VERLAUF, JSON.stringify(eintrag) + '\n') } catch {}
  try { fs.unlinkSync(datei) } catch {}
  if (log) log.end()
}
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { try { kind.kill() } catch {}; ende(null, 'abgebrochen', 'gestoppt'); process.exit(1) })
kind.on('error', e => { ende(null, 'fehler', 'startet nicht: ' + e.message); process.exit(2) })
kind.on('close', code => {
  ende(code, code === 0 ? 'fertig' : 'fehler', code === 0 ? '' : 'Ende mit Code ' + code)
  process.exit(code == null ? 1 : code)
})
