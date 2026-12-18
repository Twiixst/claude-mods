/** Token-Zähler und geschätzte Kosten (US-Dollar) einer Antwort. */
export type Zaehler = {
  ein: number
  aus: number
  cacheLesen: number
  cacheSchreiben: number
  usd: number
}

/** Eine Antwort (ein "Turn") der Hauptsitzung. */
export type Antwort = Zaehler & {
  id: string
  nr: number
  frage: string
  modell: string
  start: number
  ende: number | null
  schritte: number
  status: 'laeuft' | 'fertig' | 'abgebrochen' | 'fehler'
  /** Denkaufwand der Anfragen (low, medium, high, xhigh, max), falls gemeldet */
  aufwand?: string
}

/** Eine laufende Hintergrund-Aufgabe (Befehl oder Hilfs-Agent im Hintergrund). */
export type Hintergrund = {
  id: string
  /** verständlich: was die Aufgabe macht */
  was: string
  /** Schlüssel für die Zeitschätzung (z. B. Skriptname) */
  schluessel: string
  start: number
  /** fest angegebene Dauer in Sekunden (z. B. lauf.js --dauer), sonst null */
  vorgabe: number | null
}

/** Was Claude gerade tut (Schritt der Aufgabenliste, letztes Werkzeug). */
export type Taetigkeit = { schritt: string; nr: number; von: number; tun: string }

/** Ein Nutzungslimit (5 Stunden, Woche) wie Claude Code es zuletzt gemeldet hat. */
export type Limit = { art: string; prozent: number; zurueck: number | null }

/** Was Claude Code gerade über Chat-Länge und Limits meldet. */
export type Lage = { kontext: number; fenster: number; limits: Limit[] }

/** Rückmeldung eines Knopfs, z. B. "Claude arbeitet gerade". */
export type Meldung = { text: string; farbe: string; bis: number }

declare module 'claude-code' {
  interface PluginState {
    verbrauch: {
      antworten: Shaped<Antwort[]>
      jetzt: number
      versteckt: boolean
      lage: Lage | null
      /** Zeitpunkt der letzten Anfrage, die den Cache gelesen oder geschrieben hat. */
      cacheZeit: number
      /** Bis wann der Cache warm gehalten wird (0 = aus). */
      warmBis: number
      eingeklappt: boolean
      /** Wartet die Leiste auf die Bestätigung "Ja, komprimieren"? */
      frageKomprimieren: boolean
      /** Kurze Rückmeldung in der dritten Zeile (bis = 0: bleibt, bis sie ersetzt wird). */
      meldung: Meldung | null
      /** Hintergrund-Aufgaben, die gerade laufen */
      hintergrund: Hintergrund[]
      /** Was Claude gerade tut: Plan-Schritt und letztes Werkzeug */
      taetigkeit: Taetigkeit
    }
  }
}
