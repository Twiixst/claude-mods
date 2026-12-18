export type Lauf = {
  id: string
  titel: string
  modell: string
  start: number
  lebt: number
  schritt: string
  schritte: number
  tokens: number
}

export type Eintrag = {
  id: string
  titel: string
  modell: string
  start: number
  ende: number
  dauer: number
  ergebnis: 'fertig' | 'abgebrochen' | 'fehler'
  grund: string
  tokens: number
  protokoll: string | null
}

export type Rechenlauf = {
  id: string
  titel: string
  start: number
  lebt: number
  dauerSchaetzung: number | null
  schritt: string
  letzteZeile: string
  warnungen: number
  letzteWarnung: string
  fortschritt: { n: number; von: number } | null
  log: string | null
}

export type RechenEintrag = {
  id: string
  titel: string
  start: number
  ende: number
  dauer: number
  ergebnis: 'fertig' | 'abgebrochen' | 'fehler'
  grund: string
  warnungen: number
  letzteWarnung: string
  log: string | null
}

export type LimitWert = { rest: number; neu: number | null }

export type Limit = {
  zeit: number
  woche?: LimitWert
  fuenfStunden?: LimitWert
  andere?: { woche?: LimitWert; fuenfStunden?: LimitWert }
}

export type Modell = { id: string; name: string }

export type CodexLimit = { zeit: number; fuenfStunden?: LimitWert | null; woche?: LimitWert | null }
export type CodexModell = { id: string; name: string; stufen: string[] }
export type CodexStufe = { modell: string; denken: string }
export type CodexWahl = { normal: CodexStufe; schnell: CodexStufe; tief: CodexStufe }

declare module 'claude-code' {
  interface PluginState {
    'pruefer': {
      laeufe: Lauf[]
      verlauf: Eintrag[]
      rechnen: Rechenlauf[]
      rechenVerlauf: RechenEintrag[]
      limit: Limit | null
      limitHolt: boolean
      modell: string
      schnell: string
      modelle: Modell[]
      jetzt: number
      codexLaeufe: Lauf[]
      codexVerlauf: Eintrag[]
      codexLimit: CodexLimit | null
      codexWahl: CodexWahl
      codexModelle: CodexModell[]
    }
  }
}
