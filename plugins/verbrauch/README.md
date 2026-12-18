# Verbrauch

Leiste über der Befehlszeile für die **Hauptsitzung** (Hilfs-Agenten zählen nicht mit – die zeigt savvy-progress).

**Zeile 1 – Kosten:** Punkt (gelb blinkend = Claude arbeitet), Säulen = Kosten der letzten Antworten,
dünner bunter Balken = wofür das Geld ging (blau Eingabe, orange Ausgabe, grün Cache lesen,
violett Cache schreiben), rechts ≈ Euro, Tokens und Laufzeit.

**Zeile 2 – Limits und Chat:** Röhrchen mit Ampelfarbe für
- **5 h / Woche**: wie viel vom Nutzungslimit verbraucht ist (meldet Claude Code selbst),
- **Chat**: wie lang der Chat ist (jede Antwort liest ihn ganz neu; voll bei 250k Tokens),
- **Cache**: wie lange der Zwischenspeicher noch warm ist (1 Stunde nach der letzten Anfrage).

**Zeile 3 – Stand und Knöpfe:** links ein kurzer Satz, rechts **Komprimieren** und **Warm halten**.
Der Satz ist (der Reihe nach) die Rückmeldung eines Knopfs, ein **Tipp** (z. B. Cache kalt und Chat lang:
dann lohnt sich Komprimieren oder ein neuer Chat am meisten) oder die **Limit-Prognose**.

**Details-Fenster:** Kosten (diese Sitzung, heute, 7 Tage), je eine Grafik für das 5-Stunden- und das
Wochen-Limit (Verlauf, gestrichelt die Prognose bis zum Zurücksetzen, „Reicht“ / „Wird knapp“ / „Wird voll“),
wofür das Geld geht und jede Antwort einzeln. Der Verlauf der Limits wird ab der Installation gesammelt,
über alle Chats hinweg (8 Tage, etwa ein Punkt je Minute; melden mehrere Chats verschiedene Stände, gilt der höchste im selben Zeitfenster);
bis dahin rechnet die Prognose mit dem Durchschnitt seit Beginn des Zeitfensters.

Die Euro-Beträge sind nur eine **Schätzung** (Preisliste in `hooks/register.tsx`, Stand 16.11.2026).
Mit einem Abo zahlst du nicht pro Token; es zählt das Limit.

## Bedienen

| Knopf / Befehl | Wirkung |
| --- | --- |
| **Details** oder `/verbrauch` | Fenster mit Heute/7 Tage, Limits und der Historie jeder Antwort |
| **▾ / ▸** | zweite Zeile ein- und ausklappen (bleibt so gespeichert) |
| **✕** | Leiste nur in dieser Sitzung ausblenden (`/verbrauch an` holt sie zurück) |
| **Komprimieren** | fragt nach; erst **Ja, komprimieren** fasst den Chat zusammen (nicht, solange Claude arbeitet) |
| **Warm halten** | frischt den Cache kurz vor Ablauf auf (höchstens 2 Stunden, je ≈ 0,03 €); nochmal drücken = aus |
| `/verbrauch aus` / `an` | Leiste dauerhaft aus / wieder an |
| `/verbrauch hinweis aus` / `an` | Benachrichtigung nach Antworten über 1 Minute aus / an |

Ganz abschalten: in `~/.claude/settings.json` unter `enabledPlugins` den Eintrag
`"verbrauch@meine-mods"` auf `false` setzen.

## Zahlen ändern

Oben in `hooks/register.tsx`: `PREISE` (US-Dollar je 1 Million Tokens), `EUR_JE_USD` (Wechselkurs),
`KONTEXT_TIPP` / `KONTEXT_GRENZE` (ab wann der Chat als lang gilt), `WARM_HOECHSTENS`.
