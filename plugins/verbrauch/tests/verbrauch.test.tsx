import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { MAX_PUNKTE, messpunktAnhaengen, verlaufBereinigen } from '../hooks/prognose'
import { beschreibeWerkzeug, frageSauber, planFortschreiben } from '../hooks/register'

const BAND = {
  plugin: 'verbrauch',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 120, scroll: { offset: 0, bodyRows: 8 }, view: {} },
} as const

const PANE = {
  plugin: 'verbrauch',
  component: 'Pane',
  requestId: 'verbrauch-details',
  props: { title: 'Verbrauch', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const START = 1_000_000

function welt(on: On, kontext = 120_000) {
  const uhr = mock.clock(on, { now: START })
  mock.store(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\test' })
  on('session.usage', () => ({
    value: {
      startedAt: START,
      context: { tokens: kontext, window: 1_000_000, percent: 12 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 42, resetsAt: new Date(START + 2 * 3_600_000).toISOString() },
        { kind: 'seven_day', percentUsed: 18 },
      ],
    },
  }))
  on('command.register', () => ({ value: { command: 'verbrauch' } }))
  on('ui.notify', () => ({ value: { isSent: true, channel: 'client' } }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE }
  })
  on('turn.complete', () => ({ text: '' }))
  return uhr
}

const USAGE = {
  model: 'claude-opus-5-5',
  input_tokens: 2_000,
  output_tokens: 1_000,
  cache_read_input_tokens: 100_000,
  cache_creation_input_tokens: 10_000,
}

test('Hauptsitzung wird gezählt, Hilfs-Agenten nicht', async ($, on) => {
  const uhr = welt(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  // Hauptsitzung: eine Antwort mit zwei Anfragen, eingefügter Text
  await $.turn.start({ text: '<pasted_content id="003c">\nmir gefällt der mod\n</pasted_content id="003c">', turnId: 't1' })
  for (const index of [0, 1]) {
    for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-opus-5-5', messageCount: 1 })) void _
  }
  await uhr.advance(90_000)
  await $.turn.complete({ turnId: 't1', answer: 'fertig', reason: 'answer', usage: USAGE } as never)

  // Hilfs-Agent: darf nicht mitzählen
  await $.turn.start({ text: 'Agent', turnId: 'a1', agentId: 'x' })
  for await (const _ of $.turn.step({ turnId: 'a1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'x' })) void _
  await $.turn.complete({ turnId: 'a1', answer: '', reason: 'answer', agentId: 'x', usage: USAGE } as never)

  // 2 Anfragen: 226k Tokens. Kosten: 0,256 $ → 0,22 €
  const term = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /€/ }))?.text).toBe('≈ 0,22 €')
  expect((await term.find({ type: 'Text', text: /Tokens/ }))?.text).toBe('226k Tokens · 1 min')
  expect((await term.find({ type: 'Text', text: /^5 h/ }))?.text).toBe('5 h 42 %')
  expect((await term.find({ type: 'Text', text: /^Woche/ }))?.text).toBe('Woche 18 %')
  expect((await term.find({ type: 'Text', text: /^Chat/ }))?.text).toMatch(/120k$/)
  expect((await term.find({ type: 'Text', text: /^Cache/ }))?.text).toBe('Cache 59 min')
  expect(await term.find({ type: 'Text', text: /\$/ })).toBeUndefined()
  await term.unmount()

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const bilder = await ui.findAll({ type: 'Svg' })
    expect(bilder[0]?.props.alt).toBe('Verbrauch: ungefähr 0,22 €, 226k Tokens, 1 min')
    expect(bilder[1]?.props.alt).toBe('5-Stunden-Limit 42 %, Woche 18 %, Chat 120k Tokens, Cache noch 59 min')
    expect(String(bilder[0]?.props.source)).not.toContain('$')
    await ui.unmount()
  }

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const alts = (await pane.findAll({ type: 'Svg' })).map(b => String(b.props.alt))
  expect(alts).toContain('Antwort 1: ungefähr 0,22 €')
  const zeile = (await pane.findAll({ type: 'Svg' })).find(b => String(b.props.alt).startsWith('Antwort 1'))
  expect(String(zeile?.props.source)).toContain('📋 mir gefällt der mod')
  expect(String(zeile?.props.source)).not.toContain('pasted')
  await pane.unmount()
})

test('Komprimieren nur nach Bestätigung', async ($, on) => {
  let komprimiert = 0
  welt(on)
  on('session.compact', () => {
    komprimiert += 1
    return { skip: 'im Test' } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'verbrauch-komprimieren' })
  expect(komprimiert).toBe(0)
  // Abbrechen: nichts passiert
  await ui.press({ key: 'verbrauch-nein' })
  expect(await ui.find({ key: 'verbrauch-ja' })).toBeUndefined()
  expect(komprimiert).toBe(0)
  // Jetzt wirklich
  await ui.press({ key: 'verbrauch-komprimieren' })
  await ui.press({ key: 'verbrauch-ja' })
  expect(komprimiert).toBe(1)
  await ui.unmount()
})

test('Pfeil klappt die zweite Zeile ein, ✕ blendet aus', async ($, on) => {
  welt(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.findAll({ type: 'Svg' })).toHaveLength(3)
  await ui.press({ key: 'verbrauch-pfeil' })
  expect(await ui.findAll({ type: 'Svg' })).toHaveLength(1)
  await ui.press({ key: 'verbrauch-pfeil' })
  expect(await ui.findAll({ type: 'Svg' })).toHaveLength(3)
  await ui.press({ key: 'verbrauch-weg' })
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

test('Warm halten frischt den Cache nach 50 min auf, nicht öfter', async ($, on) => {
  let anfragen = 0
  const uhr = welt(on)
  on('model.fork', () => {
    anfragen += 1
    return { value: { isAnswered: true, text: 'ok', usage: { input_tokens: 5, output_tokens: 2, cache_read_input_tokens: 120_000, cache_creation_input_tokens: 0 } } }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.turn.start({ text: 'Hallo', turnId: 't1' })
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', messageCount: 1 })) void _
  await $.turn.complete({ turnId: 't1', answer: 'ok', reason: 'answer', usage: USAGE } as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'verbrauch-warm' })
  await uhr.advance(40 * 60_000)
  expect(anfragen).toBe(0)
  await uhr.advance(11 * 60_000)
  expect(anfragen).toBe(1)
  await uhr.advance(20 * 60_000)
  expect(anfragen).toBe(1)
  await ui.unmount()
})

test('Eine hängende Antwort blockiert das Komprimieren nicht', async ($, on) => {
  let komprimiert = 0
  welt(on)
  on('session.compact', () => {
    komprimiert += 1
    return { skip: 'im Test' } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // Ende kommt mit anderer Kennung an
  await $.turn.start({ text: 'Hallo', turnId: 't1' })
  await $.turn.complete({ turnId: 'anders', answer: 'ok', reason: 'answer', usage: USAGE } as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'verbrauch-komprimieren' })
  await ui.press({ key: 'verbrauch-ja' })
  expect(komprimiert).toBe(1)
  await ui.unmount()

  // Arbeitet Claude laut App gerade, kommt eine Rückmeldung statt Komprimieren
  const arbeit = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true }, surface: 'desktop' })
  await arbeit.press({ key: 'verbrauch-komprimieren' })
  expect(await arbeit.find({ key: 'verbrauch-ja' })).toBeUndefined()
  const texte = (await arbeit.findAll({ type: 'Svg' })).map(b => String(b.props.alt))
  expect(texte.some(x => x.includes('Claude arbeitet gerade'))).toBe(true)
  await arbeit.unmount()
})

test('Prognose für das 5-Stunden-Limit erscheint im Fenster', async ($, on) => {
  welt(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const alts = (await pane.findAll({ type: 'Svg' })).map(b => String(b.props.alt))
  // 42 % nach 3 von 5 Stunden: 14 % pro Stunde, in 2 Stunden + 28 % = 70 %
  expect(alts.find(a => a.startsWith('5-Stunden-Limit'))).toContain('≈ 70 % beim Zurücksetzen')
  await pane.unmount()
})

test('Limit-Verlauf: Wechselwerte mehrerer Chats werden geglättet, Zurücksetzen bleibt', async () => {

  const M = 60_000
  const s5 = 0
  // Zwei Chats melden abwechselnd 11 % und 8 %: im selben Fenster zählt der höhere Wert
  let v = messpunktAnhaengen([], [0, 8, 70], s5, -1)
  v = messpunktAnhaengen(v, [2 * M, 11, 72], s5, -1)
  v = messpunktAnhaengen(v, [4 * M, 8, 71], s5, -1)
  v = messpunktAnhaengen(v, [6 * M, null, null], s5, -1)
  expect(v.map(m => m[1])).toEqual([8, 11])
  expect(v.map(m => m[2])).toEqual([70, 72])
  // Neues 5-h-Fenster: 2 % wird übernommen
  v = messpunktAnhaengen(v, [5 * 60 * M, 2, 72], 5 * 60 * M - 1, -1)
  expect(v[v.length - 1]).toEqual([5 * 60 * M, 2, 72])
  // Ein Tag lang alle 10 s gemessen: höchstens ≈ 1 Punkt je Minute, nichts geht verloren
  let w: ReturnType<typeof messpunktAnhaengen> = []
  for (let t = 0; t < 24 * 60 * M; t += 10_000) w = messpunktAnhaengen(w, [t, Math.floor(t / (15 * M)) % 100, 50], null, null)
  expect(w.length <= 24 * 60 + 1).toBe(true)
  expect(w[0]?.[0]).toBe(0)
  expect(MAX_PUNKTE >= 8 * 24 * 60).toBe(true)
  // Aufräumen eines alten Verlaufs
  const alt = verlaufBereinigen([[0, 8, 72], [3000, 11, 73], [6000, 8, 72], [9000, 11, 73]])
  expect(alt.map(m => m[1])).toEqual([8, 11])
})

test('Meldungen der App werden lesbar übersetzt', async () => {
  const hinter = `<task-notification>
<task-id>bxzhj540b</task-id>
<tool-use-id>toolu_01Lv</tool-use-id>
<status>completed</status>
<summary>Background command "node messung2b.js" completed (exit code 0)</summary>
</task-notification>`
  expect(frageSauber(hinter)).toBe('⚙ Hintergrund-Aufgabe fertig: node messung2b.js')
  expect(frageSauber('<command-name>/gemini</command-name><command-args></command-args>')).toBe('⚙ Befehl /gemini')
  expect(frageSauber('<system-reminder>intern</system-reminder>Bau bitte die Mod')).toBe('Bau bitte die Mod')
  expect(frageSauber('Ganz normale Frage')).toBe('Ganz normale Frage')
})

test('Tätigkeit: Werkzeuge auf Deutsch, Plan-Schritt folgt der Aufgabenliste', async () => {
  expect(beschreibeWerkzeug({ tool: 'Read', file_path: 'C:/a/b/register.tsx' })).toBe('liest register.tsx')
  expect(beschreibeWerkzeug({ tool: 'Bash', command: 'npm test', description: 'Tests starten' })).toBe('Befehl: Tests starten')
  expect(beschreibeWerkzeug({ tool: 'Bash', command: 'node lauf.js --titel "Messung 2c" -- node m.js' })).toBe('Rechenlauf: Messung 2c')
  expect(beschreibeWerkzeug({ tool: 'mcp__ccd_turn__update_plan' })).toBe(null)
  const items = [
    { content: 'Code ansehen', status: 'in_progress' },
    { content: 'Kachel bauen', status: 'pending' },
    { content: 'Testen', status: 'pending' },
  ]
  expect(planFortschreiben({ items })).toEqual({ schritt: 'Code ansehen', nr: 1, von: 3 })
  expect(planFortschreiben({ advance: true })).toEqual({ schritt: 'Kachel bauen', nr: 2, von: 3 })
  expect(planFortschreiben({ done: [2], start: 3 })).toEqual({ schritt: 'Testen', nr: 3, von: 3 })
  expect(planFortschreiben({ advance: true })).toEqual({ schritt: '', nr: 0, von: 0 })
})

test('Fenster zeichnet mit laufender Hintergrund-Aufgabe', async ($, on) => {
  welt(on)
  on('tool.call', () => ({ result: { backgroundTaskId: 'b1' } }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'node lauf.js --titel "Messung 2d" --dauer 10 -- node m.js', run_in_background: true } as never)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: /konnte nicht zeichnen/ })).toBeUndefined()
  expect((await pane.find({ type: 'Text', text: /Messung 2d/ }))?.text).toBe('Rechenlauf: Messung 2d')
  await pane.unmount()
})

test('Fenster zeichnet die Prüfer-Kachel (Gemini + Codex) als Knopf, breit und schmal', async ($, on) => {
  welt(on)
  const dateien: Record<string, string> = {
    'C:/Users/test/.claude/gemini-frage/limit.json': JSON.stringify({ fuenfStunden: { rest: 96 } }),
    'C:/Users/test/.claude/codex-frage/limit.json': JSON.stringify({ fuenfStunden: { rest: 28, neu: null } }),
  }
  on('command.list', () => ({ value: [{ name: 'pruefer' }] }) as never)
  on('fs.read', (_$, e: any) => {
    const p = String(e.path).replace(/\\/g, '/')
    if (!(p in dateien)) throw new Error('fehlt')
    return { value: dateien[p]! } as never
  })
  on('fs.list', () => ({ value: [] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const bodyColumns of [120, 50]) {
    const pane = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns }, surface: 'desktop' })
    expect(await pane.find({ type: 'Text', text: /konnte nicht zeichnen/ })).toBeUndefined()
    const knopf = await pane.find({ type: 'Button', key: 'verbrauch-pruefer' } as never)
    expect(knopf).toBeDefined()
    await pane.unmount()
  }
})
