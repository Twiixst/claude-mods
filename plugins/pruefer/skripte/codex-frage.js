#!/usr/bin/env node
// codex-frage – ruft ChatGPT über die Codex CLI im Lese-Modus auf, meldet den
// Stand laufend für die Mod "antigravity" (Bereich Codex) und legt Frage und
// Antwort unverändert als Protokoll ab. Gegenstück zu gemini-frage.js.
//
// Nur auf ausdrückliche Ansage des Nutzers benutzen: Code-, Skript- und
// Technik-Prüfungen, z. B. wenn Geminis Limit aufgebraucht ist.
//
// Aufruf (Claude):
//   node ~/.claude/codex-frage/codex-frage.js \
//     --titel "Code-Prüfung" --frage frage.md \
//     [--protokoll "docs/Debatte/Dialog/2026-12-10 Dialog 284 – ….md"] \
//     [--schnell | --tief] [--modell …] [--denken low|medium|high] \
//     [--weiter <Gesprächs-ID>] [--timeout 900] [--text "Frage direkt als Text"]
//
// Modellwahl:
//   normal   = gpt-6.2-sol · high      (Standard für Code-/Skript-Prüfungen)
//   --schnell = gpt-6.1-terra · medium (sparsam; nie luna für Prüfungen)
//   --tief   = gpt-6.3-astra · high    (NUR wenn der Nutzer es ausdrücklich vorgibt – frisst Limit)
//   node codex-frage.js --nur-limit   (Limit aus der letzten Codex-Sitzung, kostet nichts)
//
// Sicherheit: immer --sandbox read-only und --ignore-user-config (keine
// Plugins/MCP-Server aus der Codex-App, die außerhalb der Sandbox laufen
// könnten). Anmeldung kommt weiter aus ~/.codex (codex login).

'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

// Daten immer in ~/.claude/codex-frage (dort liest sie die Mod „Prüfer“), egal von wo das Skript startet.
const BASIS = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(require('os').homedir(), '.claude'), 'codex-frage')
try { fs.mkdirSync(BASIS, { recursive: true }) } catch {}
const LAEUFE = path.join(BASIS, 'laeufe')
const VERLAUF = path.join(BASIS, 'verlauf.jsonl')
const LIMIT = path.join(BASIS, 'limit.json')
const EINSTELLUNGEN = path.join(BASIS, 'einstellungen.json')
const CODEX_HOME = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
const STANDARD = {
  normal: { modell: 'gpt-6.2-sol', denken: 'high' },
  schnell: { modell: 'gpt-6.1-terra', denken: 'medium' },
  tief: { modell: 'gpt-6.3-astra', denken: 'high' },
}

function args() {
  const a = process.argv.slice(2)
  const o = {}
  for (let i = 0; i < a.length; i++) {
    const k = a[i]
    if (!k.startsWith('--')) continue
    const name = k.slice(2)
    if (name === 'nur-limit' || name === 'schnell' || name === 'tief') { o[name] = true; continue }
    o[name] = a[++i]
  }
  return o
}
const A = args()

function fehlerEnde(text) {
  process.stderr.write('codex-frage: ' + text + '\n')
  process.exit(2)
}
function leseJson(p, sonst) { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return sonst } }

// Pfad zur codex.exe: Umgebung, sonst aus der Codex-App-Einstellung (ändert sich bei Updates).
function codexPfad() {
  if (process.env.CODEX_PFAD && fs.existsSync(process.env.CODEX_PFAD)) return process.env.CODEX_PFAD
  try {
    const t = fs.readFileSync(path.join(CODEX_HOME, 'config.toml'), 'utf8')
    const m = t.match(/CODEX_CLI_PATH\s*=\s*['"]([^'"]+)['"]/)
    if (m && fs.existsSync(m[1])) return m[1]
  } catch {}
  // Sonst die Codex CLI aus dem Suchpfad (z. B. nach „npm i -g @openai/codex“).
  return imSuchpfad('codex')
}

// Programm im Suchpfad finden: nur die absoluten Ordner aus PATH, in ihrer Reihenfolge
// (nicht das aktuelle Projekt, anders als „where“). Unter Windows zuerst .exe, dann .cmd.
function imSuchpfad(name) {
  const win = process.platform === 'win32'
  const endungen = win ? ['.exe', '.cmd', '.bat'] : ['']
  const ordner = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(d => d && path.isAbsolute(d))
  for (const d of ordner) {
    if (path.resolve(d) === path.resolve(process.cwd())) continue
    for (const e of endungen) {
      const p = path.join(d, name + e)
      try { if (fs.statSync(p).isFile()) return p } catch {}
    }
  }
  return null
}

// Limit: Codex schreibt rate_limits in seine Sitzungsdateien. Neueste Datei lesen.
function neuesteSitzungen(anzahl) {
  const wurzel = path.join(CODEX_HOME, 'sessions')
  const dateien = []
  const tiefe = (d, n) => {
    let e = []
    try { e = fs.readdirSync(d, { withFileTypes: true }) } catch { return }
    e.sort((x, y) => y.name.localeCompare(x.name))
    for (const x of e) {
      if (dateien.length >= anzahl) return
      const p = path.join(d, x.name)
      if (x.isDirectory() && n < 3) tiefe(p, n + 1)
      else if (x.isFile() && x.name.endsWith('.jsonl')) dateien.push(p)
    }
  }
  tiefe(wurzel, 0)
  return dateien
}
function holeLimit(sitzungsId) {
  let kandidaten = neuesteSitzungen(8)
  if (sitzungsId) {
    const treffer = kandidaten.filter(p => p.includes(sitzungsId))
    if (treffer.length) kandidaten = treffer
  }
  for (const p of kandidaten) {
    let text = ''
    try { text = fs.readFileSync(p, 'utf8') } catch { continue }
    const zeilen = text.split('\n')
    for (let i = zeilen.length - 1; i >= 0; i--) {
      if (!zeilen[i].includes('"rate_limits"')) continue
      let ev
      try { ev = JSON.parse(zeilen[i]) } catch { continue }
      const rl = (ev.payload && ev.payload.rate_limits) || ev.rate_limits
      if (!rl) continue
      const teil = x => {
        if (!x || !isFinite(x.used_percent)) return null
        const neu = x.resets_at ? x.resets_at * 1000 : null
        if (neu && neu < Date.now()) return { rest: 100, neu: null, zurueckgesetzt: true }
        return { rest: Math.max(0, Math.round(100 - x.used_percent)), neu }
      }
      const w = { zeit: Date.now(), fuenfStunden: teil(rl.primary), woche: teil(rl.secondary), quelle: path.basename(p) }
      if (w.fuenfStunden || w.woche) {
        try { fs.writeFileSync(LIMIT, JSON.stringify(w)) } catch {}
        return w
      }
    }
  }
  return null
}
const limitText = w => w
  ? `Limit Codex: 5 Std. ${w.fuenfStunden ? w.fuenfStunden.rest + ' %' : '?'} · Woche ${w.woche ? w.woche.rest + ' %' : '?'} (Rest)`
  : 'Limit Codex nicht gefunden'

if (A['nur-limit']) {
  const w = holeLimit()
  process.stdout.write(limitText(w) + '\n')
  process.exit(w ? 0 : 1)
}

let CODEX = codexPfad()
if (!CODEX) fehlerEnde('Codex CLI nicht gefunden (installieren mit „npm i -g @openai/codex“, dann „codex login“; oder CODEX_PFAD setzen)')
// npm legt unter Windows nur codex.cmd an; das lässt sich ohne Shell nicht starten. Dann das Node-Skript dahinter nehmen.
let CODEX_VOR = []
if (/\.(cmd|ps1)$/i.test(CODEX) || !/\.exe$/i.test(CODEX) && process.platform === 'win32') {
  const js = path.join(path.dirname(CODEX), 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
  if (fs.existsSync(js)) { CODEX_VOR = [js]; CODEX = process.execPath }
  else if (!/\.exe$/i.test(CODEX)) fehlerEnde('Codex CLI gefunden (' + CODEX + '), aber nicht direkt startbar. Bitte CODEX_PFAD auf die codex.exe oder auf …/@openai/codex/bin/codex.js setzen.')
}
if (/\.js$/i.test(CODEX)) { CODEX_VOR = [CODEX]; CODEX = process.execPath }

let frage = A.text || ''
if (A.frage) {
  try { frage = fs.readFileSync(A.frage, 'utf8') } catch { fehlerEnde('Frage-Datei nicht lesbar: ' + A.frage) }
}
frage = frage.replace(/^\uFEFF/, '').trim()
if (!frage) fehlerEnde('keine Frage (--frage Datei oder --text)')
if (frage.length > 30000) fehlerEnde('Frage zu lang (' + frage.length + ' Zeichen, höchstens 30000).')

const einst = leseJson(EINSTELLUNGEN, {})
const stufe = A.tief ? 'tief' : A.schnell ? 'schnell' : 'normal'
const wahl = Object.assign({}, STANDARD[stufe], einst[stufe] || {})
const modell = A.modell || wahl.modell
const denken = A.denken || wahl.denken
const titel = (A.titel || frage.split('\n')[0]).slice(0, 80)
const timeout = Number(A.timeout || 900)

const jetzt = new Date()
const zwei = n => String(n).padStart(2, '0')
const datum = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`
const uhr = `${zwei(jetzt.getHours())}${zwei(jetzt.getMinutes())}`
const id = `${datum}-${uhr}${zwei(jetzt.getSeconds())}-${process.pid}`

let protokoll = A.protokoll
if (!protokoll) {
  const sicher = titel.replace(/[\\/:*?"<>|]/g, '').trim() || 'Codex'
  const dialog = path.join(process.cwd(), 'docs', 'Debatte', 'Dialog')
  const ziel = fs.existsSync(dialog) ? dialog : path.join(BASIS, 'protokolle')
  protokoll = path.join(ziel, `${datum} ${uhr} – Codex ${sicher}.md`)
}
protokoll = path.resolve(protokoll)

// ---------- Stand schreiben (für die Mod) ----------
fs.mkdirSync(LAEUFE, { recursive: true })
const laufDatei = path.join(LAEUFE, id + '.json')
const stand = {
  id, titel, modell: modell + ' · ' + denken, ordner: process.cwd(), protokoll,
  start: jetzt.getTime(), lebt: jetzt.getTime(),
  schritt: 'startet', schritte: 0, tokens: 0, gespraech: A.weiter || null, pid: process.pid,
}
let zuletzt = 0
let wartet = null
function schreibeStand(sofort) {
  stand.lebt = Date.now()
  const los = () => {
    wartet = null
    zuletzt = Date.now()
    try { fs.writeFileSync(laufDatei + '.tmp', JSON.stringify(stand)); fs.renameSync(laufDatei + '.tmp', laufDatei) } catch {}
  }
  if (sofort) { if (wartet) clearTimeout(wartet); return los() }
  if (wartet) return
  wartet = setTimeout(los, Math.max(0, 1000 - (Date.now() - zuletzt)))
}
schreibeStand(true)
const herz = setInterval(() => schreibeStand(false), 10000)

// Prüf-Stufen: Standard „nachsuchen“.
//   --stufe paket      nur aus der Frage antworten, keine Projektdateien öffnen
//   --stufe nachsuchen Paket zuerst, bei konkretem Verdacht höchstens 3 gezielte Zugriffe, Grund nennen
//   --stufe frei       freie Suche (neues Konzept, Meilenstein-Gegenprüfung, unklare Fehler)
if (A.stufe !== undefined && !['paket', 'nachsuchen', 'frei'].includes(A.stufe)) { process.stderr.write('Unbekannte --stufe: ' + A.stufe + ' (paket | nachsuchen | frei)\n'); process.exit(2) }
const STUFE = A.stufe || 'nachsuchen'
const HINWEIS_STUFE = {
  paket: '\n\n(Prüf-Stufe: Paket. Alles Nötige steht in dieser Frage. Öffne keine Projektdateien und suche nicht. Fehlt dir etwas Wichtiges, nenne die Datei und warum, statt selbst zu suchen.)',
  nachsuchen: '\n\n(Prüf-Stufe: Paket + Nachsuchen. Prüfe zuerst nur, was in der Frage steht oder ausdrücklich genannt ist. Hast du einen konkreten Verdacht außerhalb davon (Nebenwirkung, Widerspruch, fehlende Datei), darfst du gezielt nachsehen: höchstens 3 Zugriffe (Suche oder Datei-Ausschnitt), kein freies Durchkämmen. Schreibe am Ende eine Zeile „Nachgesucht: … (Grund)“ oder „Nachgesucht: nichts“.)',
  frei: '\n\n(Prüf-Stufe: frei. Du darfst frei im Projekt suchen und lesen, auch was Claude nicht genannt hat. Suche gezielt nach dem, was Claude übersehen haben könnte. Nenne am Ende kurz, was du gelesen hast.)',
}
const limitDelta = (v, n) => {
  const d = k => { if (!(v && n && v[k] && n[k] && Number.isFinite(v[k].rest) && Number.isFinite(n[k].rest))) return null; const x = v[k].rest - n[k].rest; return x < 0 ? null : x } // x < 0 = Limit-Fenster zurückgesetzt
  const f = x => x === null ? '? (Reset oder unbekannt)' : (x === 0 ? '0' : '−' + x) + ' %-Pkt.'
  return { fuenfStunden: d('fuenfStunden'), woche: d('woche'), text: `Verbrauch: 5 Std. ${f(d('fuenfStunden'))} · Woche ${f(d('woche'))} (Rest vorher → nachher: Woche ${v && v.woche ? v.woche.rest : '?'} → ${n && n.woche ? n.woche.rest : '?'} %)` }
}
const limitVorher = holeLimit() // liest nur die letzte Sitzungsdatei, kostet nichts
const frageCodex = frage + HINWEIS_STUFE[STUFE]

// ---------- codex exec starten (Frage über stdin) ----------
// "exec resume" kennt kein --sandbox/--color: Lese-Modus darum zusätzlich über -c sandbox_mode.
// Windows-Sandbox: die Wahl aus der eigenen Codex-Konfiguration ([windows] sandbox), sonst „unelevated“.
// „elevated“ braucht eine einmalige Einrichtung mit Admin-Rechten (macht die Codex-App); die reine CLI hat sie meist nicht.
function windowsSandbox() {
  try {
    const t = fs.readFileSync(path.join(CODEX_HOME, 'config.toml'), 'utf8')
    const ab = t.search(/^\[windows\]\s*$/m)
    if (ab >= 0) {
      const rest = t.slice(ab).split(/\r?\n/).slice(1)
      for (const z of rest) {
        if (/^\s*\[/.test(z)) break
        const m = z.match(/^\s*sandbox\s*=\s*["']([a-z-]+)["']/)
        if (m) return m[1]
      }
    }
  } catch {}
  return 'unelevated'
}
const gemeinsam = ['--json', '--ignore-user-config', '--skip-git-repo-check',
  '-m', modell, '-c', `model_reasoning_effort="${denken}"`, '-c', 'sandbox_mode="read-only"',
  '-c', 'approval_policy="never"', '-c', `windows.sandbox="${windowsSandbox()}"`]
const argv = A.weiter
  ? ['exec', 'resume', ...gemeinsam, A.weiter, '-']
  : ['exec', ...gemeinsam, '--sandbox', 'read-only', '--color', 'never', '-C', process.cwd(), '-']

const kind = spawn(CODEX, [...CODEX_VOR, ...argv], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, cwd: process.cwd() })
kind.stdin.end(frageCodex, 'utf8')

let rest = ''
let antwort = ''
let fehlerText = ''
let geschafft = false
const kurz = s => String(s || '').replace(/\s+/g, ' ').trim()

function verarbeite(z) {
  let ev
  try { ev = JSON.parse(z) } catch { return }
  const typ = ev.type || ''
  if (typ === 'thread.started') { stand.gespraech = ev.thread_id || stand.gespraech; schreibeStand(true); return }
  if (typ === 'turn.started') { stand.schritt = 'denkt nach'; schreibeStand(false); return }
  if (typ === 'item.started' || typ === 'item.completed') {
    const it = ev.item || {}
    if (typ === 'item.completed') stand.schritte++
    if (it.type === 'command_execution') stand.schritt = 'liest: ' + kurz(it.command).slice(0, 60)
    else if (it.type === 'reasoning') stand.schritt = 'denkt nach'
    else if (it.type === 'agent_message') {
      stand.schritt = 'schreibt Antwort'
      if (typ === 'item.completed' && it.text) antwort = it.text
    } else if (it.type === 'error') fehlerText += kurz(it.message) + ' '
    schreibeStand(false)
    return
  }
  if (typ === 'turn.completed') {
    const u = ev.usage || {}
    stand.tokens += (u.input_tokens || 0) + (u.output_tokens || 0)
    geschafft = true
    return
  }
  if (typ === 'turn.failed') { fehlerText += kurz(ev.error && ev.error.message) + ' '; return }
  if (typ === 'error') fehlerText += kurz(ev.message) + ' '
}

kind.stdout.setEncoding('utf8')
kind.stdout.on('data', d => {
  rest += d
  let i
  while ((i = rest.indexOf('\n')) >= 0) { const z = rest.slice(0, i).trim(); rest = rest.slice(i + 1); if (z) verarbeite(z) }
})
kind.stderr.setEncoding('utf8')
kind.stderr.on('data', d => { if (fehlerText.length < 4000) fehlerText += d })

let beendet = false
const zeitGrenze = setTimeout(() => { try { kind.kill() } catch {}; fertig('abgebrochen', 'Zeitgrenze ' + timeout + ' s') }, timeout * 1000)
function abbruch(signal) { try { kind.kill() } catch {}; fertig('abgebrochen', 'gestoppt (' + signal + ')') }
process.on('SIGTERM', () => abbruch('SIGTERM'))
process.on('SIGINT', () => abbruch('SIGINT'))

kind.on('error', e => fertig('fehler', 'codex startet nicht: ' + e.message))
kind.on('close', code => {
  if (rest.trim()) verarbeite(rest.trim())
  if (geschafft && antwort.trim()) return fertig('fertig', '')
  if (/rate.?limit|usage limit|quota/i.test(fehlerText)) return fertig('fehler', 'Limit erreicht: ' + kurz(fehlerText).slice(0, 200))
  fertig('fehler', kurz(fehlerText).slice(0, 300) || ('Ende mit Code ' + code))
})

function fertig(art, grund) {
  if (beendet) return
  beendet = true
  clearInterval(herz)
  clearTimeout(zeitGrenze)
  if (wartet) clearTimeout(wartet)
  const ende = Date.now()
  const dauer = Math.round((ende - stand.start) / 1000)

  const lim = holeLimit(stand.gespraech)
  const verbrauch = limitDelta(limitVorher, lim)
  let protokollOk = false
  if (antwort.trim() || art !== 'fertig') {
    const kopf = [
      `# ${titel}, ${datum.split('-').reverse().join('.')}`,
      '',
      `Modell: ${modell} (Denkstufe ${denken}) · Modus: read-only (Lese-Modus) · Prüf-Stufe: ${STUFE} · Aufruf über Codex CLI durch Claude (codex-frage). Frage und Antwort unverändert.`,
      `Dauer: ${Math.floor(dauer / 60)}:${zwei(dauer % 60)} Min. · Ergebnis: ${art}${grund ? ' (' + grund + ')' : ''} · Gespräch: ${stand.gespraech || '–'}`,
      `Limit Codex ${verbrauch.text} · Tokens: ${stand.tokens}`,
      '',
      '## Frage (Claude)',
      '```',
      frage,
      '```',
      '',
      '## Antwort (Codex)',
      '',
      antwort.trim() || '_(keine Antwort)_',
      '',
    ].join('\n')
    try { fs.mkdirSync(path.dirname(protokoll), { recursive: true }); fs.writeFileSync(protokoll, kopf); protokollOk = true } catch {}
  }

  const eintrag = {
    id, titel, modell: stand.modell, ordner: stand.ordner, start: stand.start, ende, dauer,
    ergebnis: art, grund: grund || '', tokens: stand.tokens, gespraech: stand.gespraech, stufe: STUFE,
    verbrauchWoche: verbrauch.woche, verbrauch5h: verbrauch.fuenfStunden,
    protokoll: protokollOk ? protokoll : null,
  }
  try { fs.appendFileSync(VERLAUF, JSON.stringify(eintrag) + '\n') } catch {}
  try { fs.unlinkSync(laufDatei) } catch {}

  const out = []
  out.push(`CODEX ${art.toUpperCase()} nach ${Math.floor(dauer / 60)}:${zwei(dauer % 60)} Min. · ${stand.modell}${grund ? ' · ' + grund : ''}`)
  if (stand.gespraech) out.push(`Gespräch: ${stand.gespraech}  (Nachfrage: --weiter ${stand.gespraech})`)
  if (protokollOk) out.push(`Protokoll: ${protokoll}`)
  out.push('', antwort.trim() || '(keine Antwort)')
  out.push('', 'Limit Codex ' + verbrauch.text, limitText(lim))
  process.stdout.write(out.join('\n') + '\n')
  process.exit(art === 'fertig' ? 0 : 1)
}
