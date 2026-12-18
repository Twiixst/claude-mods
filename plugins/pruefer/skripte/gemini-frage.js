#!/usr/bin/env node
// gemini-frage – ruft Gemini (Antigravity CLI agy) im Lese-Modus auf,
// meldet den Stand laufend für die Mod "gemini-anzeige" und legt Frage und
// Antwort unverändert als Protokoll ab.
//
// Aufruf (Claude startet es mit run_in_background):
//   node ~/.claude/gemini-frage/gemini-frage.js \
//     --titel "Code-Prüfung 2b" --frage frage.md \
//     [--protokoll "docs/Debatte/Dialog/2026-11-26 Dialog 7 – ….md"] \
//     [--modell gemini-4-neon-high] [--weiter <Gesprächs-ID> | --weiter-letztes] \
//     [--timeout 500] [--text "Frage direkt als Text"] [--schnell] [--schreiben] [--streng]
//   node gemini-frage.js --nur-limit      (nur das Nutzungslimit abfragen)
//   node gemini-frage.js --modelle        (Modell-Liste für die Mod holen)
//
// Ohne --modell gilt die Wahl aus einstellungen.json (der Nutzer stellt sie in
// der Mod ein): "modell" für normale Fragen, "schnell" mit --schnell für
// kurze, günstige Nachfragen. Verbrauch: einmal /usage nach jedem Aufruf.

'use strict'
const fs = require('fs')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

// Daten immer in ~/.claude/gemini-frage (dort liest sie die Mod „Prüfer“), egal von wo das Skript startet.
const BASIS = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(require('os').homedir(), '.claude'), 'gemini-frage')
try { fs.mkdirSync(BASIS, { recursive: true }) } catch {}
const LAEUFE = path.join(BASIS, 'laeufe')
const VERLAUF = path.join(BASIS, 'verlauf.jsonl')
const LIMIT = path.join(BASIS, 'limit.json')
const EINSTELLUNGEN = path.join(BASIS, 'einstellungen.json')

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
const AGY = process.env.AGY_PFAD ||
  imSuchpfad('agy') ||
  [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft/WinGet/Links/agy.exe')].find(x => x && fs.existsSync(x)) ||
  'agy'
const STANDARD_MODELL = 'gemini-4-neon-high'
const STANDARD_SCHNELL = 'gemini-4-hydrogen-medium'

// ---------- Argumente ----------
function args() {
  const a = process.argv.slice(2)
  const o = {}
  for (let i = 0; i < a.length; i++) {
    const k = a[i]
    if (!k.startsWith('--')) continue
    const name = k.slice(2)
    if (name === 'weiter-letztes' || name === 'schnell' || name === 'schreiben' || name === 'streng' || name === 'nur-limit' || name === 'modelle') { o[name] = true; continue }
    o[name] = a[++i]
  }
  return o
}
const A = args()

function fehlerEnde(text) {
  process.stderr.write('gemini-frage: ' + text + '\n')
  process.exit(2)
}

if (A['modelle']) {
  const l = holeModelle()
  process.stdout.write(l.length + ' Modelle\n')
  process.exit(l.length ? 0 : 1)
}
if (A['nur-limit']) {
  const w = holeLimit()
  process.stdout.write(w ? `Limit Gemini: 5 Std. ${w.fuenfStunden ? w.fuenfStunden.rest + ' %' : '?'} · Woche ${w.woche ? w.woche.rest + ' %' : '?'}\n` : 'Limit nicht abrufbar\n')
  process.exit(w ? 0 : 1)
}

let frage = A.text || ''
if (A.frage) {
  try { frage = fs.readFileSync(A.frage, 'utf8') } catch (e) { fehlerEnde('Frage-Datei nicht lesbar: ' + A.frage) }
}
frage = frage.replace(/^\uFEFF/, '').trim()
if (!frage) fehlerEnde('keine Frage (--frage Datei oder --text)')
if (frage.length > 30000) fehlerEnde('Frage zu lang (' + frage.length + ' Zeichen, höchstens 30000). Lange Inhalte als Datei ins Projekt legen und darauf verweisen.')

function leseJson(p, sonst) { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return sonst } }
const einst = leseJson(EINSTELLUNGEN, {})
const modell = A.modell || (A.schnell ? einst.schnell || STANDARD_SCHNELL : einst.modell || STANDARD_MODELL)
const titel = (A.titel || frage.split('\n')[0]).slice(0, 80)
const timeout = Number(A.timeout || 500)

const jetzt = new Date()
const zwei = n => String(n).padStart(2, '0')
const datum = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`
const uhr = `${zwei(jetzt.getHours())}${zwei(jetzt.getMinutes())}`
const id = `${datum}-${uhr}${zwei(jetzt.getSeconds())}-${process.pid}`

let protokoll = A.protokoll
if (!protokoll) {
  const sicher = titel.replace(/[\\/:*?"<>|]/g, '').trim() || 'Gemini'
  const dialog = path.join(process.cwd(), 'docs', 'Debatte', 'Dialog')
  const ziel = fs.existsSync(dialog) ? dialog : path.join(BASIS, 'protokolle')
  protokoll = path.join(ziel, `${datum} ${uhr} – ${sicher}.md`)
}
protokoll = path.resolve(protokoll)

// ---------- Stand schreiben ----------
fs.mkdirSync(LAEUFE, { recursive: true })
const laufDatei = path.join(LAEUFE, id + '.json')
const stand = {
  id, titel, modell, ordner: process.cwd(), protokoll,
  start: jetzt.getTime(), lebt: jetzt.getTime(),
  schritt: 'startet', schritte: 0, tokens: 0, gespraech: null, pid: process.pid,
}
let zuletztGeschrieben = 0
let wartet = null
function schreibeStand(sofort) {
  stand.lebt = Date.now()
  const los = () => {
    wartet = null
    zuletztGeschrieben = Date.now()
    try { fs.writeFileSync(laufDatei + '.tmp', JSON.stringify(stand)); fs.renameSync(laufDatei + '.tmp', laufDatei) } catch {}
  }
  if (sofort) { if (wartet) clearTimeout(wartet); return los() }
  if (wartet) return
  const rest = 1000 - (Date.now() - zuletztGeschrieben) // höchstens 1× je Sekunde
  wartet = setTimeout(los, Math.max(0, rest))
}
schreibeStand(true)
const herz = setInterval(() => schreibeStand(false), 10000) // Lebenszeichen

// ---------- agy starten ----------
// --schreiben (der Nutzer 01.12.2026): Gemini darf Dateien ändern und Befehle ausführen wie Claude.
// Ohne --schreiben bleibt der Lese-Modus. Nach jedem Schreib-Lauf prüft Claude git status/diff.
// Standard seit 14.12.2026: Prüf-Modus = agy „auto“, Gemini darf alles lesen und Such-/Lese-Befehle
// ausführen, soll aber nichts ändern. Wächter: git-Stand vorher/nachher vergleichen, Abweichung -> ACHTUNG im Ergebnis.
// --streng = alter Lese-Modus (plan + sandbox, keine Befehle). --schreiben = Gemini darf ändern (nur nach Absprache).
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
const MODUSNAME = A.schreiben ? 'auto (Schreib-Modus)' : A.streng ? 'plan (strenger Lese-Modus)' : 'auto (Prüf-Modus: lesen + suchen, nichts ändern)'
const modus = A.schreiben ? ['--mode', 'auto'] : A.streng ? ['--mode', 'plan', '--sandbox'] : ['--mode', 'auto']
const HINWEIS_STRENG = '\n\n(Technik-Hinweis: Lese-Modus. Führe KEINE Befehle/Shell aus – sie werden automatisch gesperrt und deine Antwort geht verloren. Öffne Dateien nur mit dem Lese-Werkzeug und nur im Projektordner.)'
const HINWEIS_PRUEF = '\n\n(Technik-Hinweis: Prüf-Modus. Du darfst alle Dateien lesen und Such-/Lese-Befehle ausführen (z. B. rg, grep, ls, cat, git log/diff/show/status, node --check). Ändere, erstelle oder lösche KEINE Datei, starte keine Rechenläufe, Tests oder Simulatoren und keine git-Befehle, die etwas verändern (add, commit, checkout, reset, stash). Claude prüft den git-Stand vorher und nachher.)'
const HINWEIS_NUR_AENDERN = '\n\n(Technik-Hinweis: Ändere, erstelle oder lösche KEINE Datei. Claude prüft den git-Stand vorher und nachher.)'
const frageAgy = A.schreiben ? frage : frage + (A.streng ? HINWEIS_STRENG : STUFE === 'paket' ? HINWEIS_NUR_AENDERN : HINWEIS_PRUEF) + HINWEIS_STUFE[STUFE]
const limitVorher = holeLimit() // /usage kostet kein Modell-Limit
function gitStand() {
  try {
    const st = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8', windowsHide: true }).stdout || ''
    const df = spawnSync('git', ['diff', 'HEAD'], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 }).stdout || ''
    return st + '\n#DIFF#\n' + df
  } catch { return null }
}
const gitVorher = A.schreiben ? null : gitStand()
const argv = ['-p', frageAgy, '--model', modell, ...modus,
  '--output-format', 'stream-json', '--print-timeout', timeout + 's']
if (A.weiter) argv.push('--conversation', A.weiter)
else if (A['weiter-letztes']) argv.push('--continue')

const kind = spawn(AGY, argv, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
let rest = ''
let antwort = ''
let ergebnis = null
let abgelehnt = null
let fehlerText = ''

const kurz = s => String(s || '').replace(/\s+/g, ' ').trim()
function dateiName(p) { return p ? path.basename(String(p)) : '' }
function beschreibeWerkzeug(name, par) {
  par = par || {}
  const pfad = par.Path || par.path || par.AbsolutePath || par.File || par.file || par.DirectoryPath || par.directory
  switch (name) {
    case 'read_file': case 'view_file': return 'liest ' + dateiName(pfad)
    case 'list_dir': case 'list_directory': return 'schaut in ' + (dateiName(pfad) || 'Ordner')
    case 'grep_search': case 'search': case 'find_by_name':
      return 'sucht ' + kurz(par.Query || par.query || par.Pattern || par.pattern || '').slice(0, 40)
    case 'run_command': return 'will Befehl ausführen'
    default: return name.replace(/_/g, ' ') + (pfad ? ' ' + dateiName(pfad) : '')
  }
}

function verarbeite(z) {
  let ev
  try { ev = JSON.parse(z) } catch { return }
  if (ev.event === 'init') { stand.gespraech = ev.conversation_id || null; schreibeStand(true); return }
  if (ev.event === 'step_update') {
    const s = ev.step_update || {}
    if (s.usage && s.usage.total_tokens) stand.tokens += s.usage.total_tokens
    if (s.state === 'DONE') stand.schritte++
    if (s.step_type === 'tool' && s.state === 'ACTIVE') stand.schritt = beschreibeWerkzeug(s.tool_name || '', s.tool_info && s.tool_info.parameters)
    else if (s.step_type === 'agent_response' && s.state === 'ACTIVE') stand.schritt = s.text_delta ? 'schreibt Antwort' : 'denkt nach'
    else if (/think|plan/i.test(s.step_type || '')) stand.schritt = 'denkt nach'
    else if (s.state === 'DONE' && s.step_type === 'tool') stand.schritt = 'denkt nach'
    const ausgabe = s.tool_info && s.tool_info.output
    if (ausgabe && /denied|permission/i.test(ausgabe)) abgelehnt = kurz(ausgabe).slice(0, 160)
    schreibeStand(false)
    return
  }
  if (ev.event === 'result') { ergebnis = ev.result || {}; antwort = ergebnis.response || antwort; return }
  if (ev.event === 'error') fehlerText += kurz(ev.error && (ev.error.message || ev.error)) + ' '
}

kind.stdout.setEncoding('utf8')
kind.stdout.on('data', d => {
  rest += d
  let i
  while ((i = rest.indexOf('\n')) >= 0) { const z = rest.slice(0, i).trim(); rest = rest.slice(i + 1); if (z) verarbeite(z) }
})
kind.stderr.setEncoding('utf8')
kind.stderr.on('data', d => { fehlerText += d })

let beendet = false
function abbruch(signal) {
  if (beendet) return
  try { kind.kill() } catch {}
  fertig(null, 'abgebrochen', 'gestoppt (' + signal + ')')
}
process.on('SIGTERM', () => abbruch('SIGTERM'))
process.on('SIGINT', () => abbruch('SIGINT'))
process.on('SIGHUP', () => abbruch('SIGHUP'))

kind.on('error', e => fertig(null, 'fehler', 'agy startet nicht: ' + e.message))
kind.on('close', code => {
  if (rest.trim()) verarbeite(rest.trim())
  const status = ergebnis && ergebnis.status
  let achtung = ''
  if (gitVorher !== null) {
    const nachher = gitStand()
    if (nachher !== null && nachher !== gitVorher) {
      achtung = 'ACHTUNG: git-Stand hat sich während der Gemini-Frage geändert – Claude muss git status/diff prüfen. '
      process.stderr.write('WARNUNG ' + achtung + '\n')
    }
  }
  if (status === 'SUCCESS' && antwort.trim()) return fertig(code, 'fertig', achtung + (abgelehnt ? 'Befehl gesperrt: ' + abgelehnt : ''))
  if (abgelehnt) return fertig(code, 'abgebrochen', 'wollte Befehl ausführen: ' + abgelehnt)
  if (/quota|exhausted|limit/i.test(fehlerText)) return fertig(code, 'fehler', 'Limit erreicht: ' + kurz(fehlerText).slice(0, 200))
  fertig(code, 'fehler', kurz((status ? 'Status ' + status + '. ' : '') + fehlerText).slice(0, 300) || ('Ende mit Code ' + code))
})

function holeLimit() {
  // /usage fragt nur den Kontostand ab, kein Modell. MSYS_NO_PATHCONV für Git Bash.
  try {
    const r = spawnSync(AGY, ['-p', '/usage', '--print-timeout', '40s'], {
      encoding: 'utf8', timeout: 60000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MSYS_NO_PATHCONV: '1' },
    })
    const gruppen = { gemini: {}, andere: {} }
    for (const z of String(r.stdout || '').split(/\r?\n/)) {
      const t = z.split('\t')
      if (t.length < 4) continue
      const pct = parseInt(t[2], 10)
      if (!isFinite(pct)) continue
      const g = /^Gemini/i.test(t[0]) ? 'gemini' : /claude|gpt/i.test(t[0]) ? 'andere' : null
      const art = /week/i.test(t[1]) ? 'woche' : /five|5/i.test(t[1]) ? 'fuenfStunden' : null
      const neu = Date.parse(t[3])
      if (g && art) gruppen[g][art] = { rest: pct, neu: neu > 86400000 ? neu : null }
    }
    const w = gruppen.gemini
    if (w.woche || w.fuenfStunden) {
      fs.writeFileSync(LIMIT, JSON.stringify({ zeit: Date.now(), ...w, andere: gruppen.andere }))
      return w
    }
  } catch {}
  return null
}

function holeModelle() {
  // "agy models" holt nur die Liste, fragt kein Modell.
  const r = spawnSync(AGY, ['models'], { encoding: 'utf8', timeout: 60000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const liste = []
  for (const z of String(r.stdout || '').split(/\r?\n/)) {
    const t = z.split('\t')
    if (t.length >= 2 && /^[a-z0-9.-]+$/i.test(t[0].trim())) liste.push({ id: t[0].trim(), name: t[1].trim() })
  }
  if (liste.length) fs.writeFileSync(path.join(BASIS, 'modelle.json'), JSON.stringify({ zeit: Date.now(), liste }))
  return liste
}

function fertig(code, art, grund) {
  if (beendet) return
  beendet = true
  clearInterval(herz)
  if (wartet) clearTimeout(wartet)
  const ende = Date.now()
  const dauer = Math.round((ende - stand.start) / 1000)

  const lim = holeLimit()
  const verbrauch = limitDelta(limitVorher, lim)
  // Protokoll: Frage und Antwort unverändert
  let protokollOk = false
  if (antwort.trim() || art !== 'fertig') {
    const kopf = [
      `# ${titel}, ${datum.split('-').reverse().join('.')}`,
      '',
      `Modell: ${modell} · Modus: ${MODUSNAME} · Prüf-Stufe: ${STUFE} · Aufruf über agy durch Claude (gemini-frage). Frage und Antwort unverändert.`,
      `Dauer: ${Math.floor(dauer / 60)}:${zwei(dauer % 60)} Min. · Ergebnis: ${art}${grund ? ' (' + grund + ')' : ''} · Gespräch: ${stand.gespraech || '–'}`,
      `Limit Gemini ${verbrauch.text} · Tokens: ${stand.tokens}`,
      '',
      '## Frage (Claude)',
      '```',
      frage,
      '```',
      '',
      '## Antwort (Gemini)',
      '',
      antwort.trim() || '_(keine Antwort)_',
      '',
    ].join('\n')
    try { fs.mkdirSync(path.dirname(protokoll), { recursive: true }); fs.writeFileSync(protokoll, kopf); protokollOk = true } catch {}
  }

  const eintrag = {
    id, titel, modell, ordner: stand.ordner, start: stand.start, ende, dauer,
    ergebnis: art, grund: grund || '', tokens: stand.tokens, gespraech: stand.gespraech, stufe: STUFE,
    verbrauchWoche: verbrauch.woche, verbrauch5h: verbrauch.fuenfStunden,
    protokoll: protokollOk ? protokoll : null,
  }
  try { fs.appendFileSync(VERLAUF, JSON.stringify(eintrag) + '\n') } catch {}
  try { fs.unlinkSync(laufDatei) } catch {}

  // Ausgabe für Claude
  const out = []
  out.push(`GEMINI ${art.toUpperCase()} nach ${Math.floor(dauer / 60)}:${zwei(dauer % 60)} Min. · ${modell}${grund ? ' · ' + grund : ''}`)
  if (stand.gespraech) out.push(`Gespräch: ${stand.gespraech}  (Nachfrage: --weiter ${stand.gespraech})`)
  if (protokollOk) out.push(`Protokoll: ${protokoll}`)
  out.push('', antwort.trim() || '(keine Antwort)')
  process.stdout.write(out.join('\n') + '\n')

  process.stdout.write(`\nLimit Gemini ${verbrauch.text}\n`)
  if (lim) process.stdout.write(`Limit Gemini: 5 Std. ${lim.fuenfStunden ? lim.fuenfStunden.rest + ' %' : '?'} · Woche ${lim.woche ? lim.woche.rest + ' %' : '?'}\n`)
  process.exit(art === 'fertig' ? 0 : 1)
}
