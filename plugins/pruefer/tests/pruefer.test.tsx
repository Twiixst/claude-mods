import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const START = 1_800_000_000_000

const PANE = {
  plugin: 'pruefer',
  component: 'Pane',
  requestId: 'pruefer',
  props: { title: 'Prüfer', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

// Kleine Datei-Welt: nur die Dateien, die die Mod liest.
function welt(on: On, dateien: Record<string, string>) {
  mock.clock(on, { now: START })
  mock.store(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\test' })
  // Die Engine reicht Windows-Pfade mit \ weiter: einheitlich auf / bringen.
  const p = (x: string) => String(x).replace(/\\/g, '/')
  const ordner = (o: string) => Object.keys(dateien).filter(k => k.startsWith(o + '/') && !k.slice(o.length + 1).includes('/'))
  on('fs.read', (_$, e: any) => {
    if (!(p(e.path) in dateien)) throw new Error('fehlt: ' + e.path)
    return { value: dateien[p(e.path)]! } as never
  })
  on('fs.stat', (_$, e: any) => {
    if (!(p(e.path) in dateien)) throw new Error('fehlt: ' + e.path)
    return { value: { kind: 'file', size: dateien[p(e.path)]!.length, mtimeMs: START } } as never
  })
  on('fs.list', (_$, e: any) => ({ value: ordner(p(e.path)).map(k => ({ name: k.slice(p(e.path).length + 1), kind: 'file' })) }) as never)
  on('fs.write', (_$, e: any) => {
    dateien[p(e.path)] = e.text ?? e.data
    return { value: undefined } as never
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  on('command.register', () => ({ value: { command: 'pruefer' } }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
}

const CX = 'C:/Users/test/.claude/codex-frage'
const GM = 'C:/Users/test/.claude/gemini-frage'

test('Prüfer zeigt laufenden Codex-Aufruf, Codex-Limit und Codex-Modellwahl', async ($, on) => {
  welt(on, {
    [`${GM}/limit.json`]: JSON.stringify({ zeit: START, woche: { rest: 30, neu: null }, fuenfStunden: { rest: 96, neu: null } }),
    [`${GM}/modelle.json`]: JSON.stringify({ zeit: START, liste: [{ id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }] }),
    [`${CX}/limit.json`]: JSON.stringify({ zeit: START, fuenfStunden: { rest: 98, neu: START + 3_600_000 }, woche: { rest: 65, neu: null } }),
    [`${CX}/einstellungen.json`]: JSON.stringify({ normal: { modell: 'gpt-6.2-sol', denken: 'high' } }),
    [`${CX}/laeufe/a.json`]: JSON.stringify({ id: 'a', titel: 'Code-Prüfung Test', modell: 'gpt-6.2-sol · high', start: START - 30_000, lebt: START, schritt: 'denkt nach', schritte: 1, tokens: 0 }),
    [`${CX}/verlauf.jsonl`]: JSON.stringify({ id: 'v1', titel: 'Codex Testfrage', modell: 'gpt-6.2-sol · high', start: START - 600_000, ende: START - 580_000, dauer: 20, ergebnis: 'fertig', grund: '', tokens: 1200, protokoll: null }) + '\n',
    ['C:/Users/test/.codex/models_cache.json']: JSON.stringify({ models: [
      { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'medium' }, { effort: 'high' }], visibility: 'list' },
      { slug: 'gpt-reserve', display_name: 'GPT-Reserve', visibility: 'hide' },
    ] }),
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: /konnte nicht zeichnen/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /Codex arbeitet/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'Code-Prüfung Test' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'Codex (ChatGPT)' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'Tiefe Prüfung (frisst Limit)' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /Codex Testfrage/ })).toBeDefined()
  await pane.unmount()
})

test('Prüfer zeichnet ohne Dateien (alles leer)', async ($, on) => {
  welt(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: /Prüfer ruhen/ })).toBeDefined()
  await pane.unmount()
})
