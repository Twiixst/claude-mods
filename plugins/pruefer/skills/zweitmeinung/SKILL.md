---
name: zweitmeinung
description: Fragt Gemini (Antigravity CLI) oder ChatGPT (Codex CLI) nach einer unabhängigen Zweitmeinung zu Code, Plänen oder Entscheidungen und legt Frage und Antwort als Protokoll ab. Nutzen, wenn die Person sagt „lass Gemini/Codex drüberschauen“, „frag ChatGPT“, „hol eine Zweitmeinung“ oder eine Prüfung durch ein anderes Modell will.
---

# Zweitmeinung von Gemini oder Codex

Die Skripte der Mod „Prüfer“ starten Gemini bzw. Codex ohne Rückfragen. Beide dürfen das Projekt lesen und durchsuchen:

- **Codex** läuft technisch gesperrt im Nur-Lesen-Modus (`--sandbox read-only`).
- **Gemini** läuft im Modus `auto`. Es wird angewiesen, nichts zu ändern, und das Skript vergleicht den git-Stand vorher und nachher. Bei Abweichungen meldet es „ACHTUNG“. Eine harte Sperre ist das nicht: Nach einer ACHTUNG-Meldung immer `git status` und `git diff` prüfen. Wer es streng will, nimmt `--streng`. Dann kann Gemini allerdings keine Such-Befehle ausführen und liefert öfter keine Antwort.

Während sie arbeiten, zeigt das Prüfer-Fenster (`/pruefer`) den Fortschritt an.

Die Skripte liegen in diesem Plugin unter `<Basisordner dieses Skills>/../../skripte/`. Nimm immer diese Fassung, denn sie ist nach einem Update der Mod automatisch aktuell. Ihre Daten (Verlauf, Limit, Modellwahl) schreiben sie immer nach `~/.claude/gemini-frage/` bzw. `~/.claude/codex-frage/`, wo das Fenster sie liest.

Scheitert der Start, weil `agy` oder `codex` fehlt oder nicht angemeldet ist, zuerst den Skill `pruefer-einrichten` befolgen.

## Ablauf

1. **Eigene Sicht zuerst.** Notiere vorher kurz deine eigene Einschätzung, damit die Antwort ein echter Vergleich ist. Gib dem anderen Modell deine Liste nicht mit, sondern nur die Aufgabe und den Wortlaut der Person.
2. **Frage-Datei schreiben** (z. B. in deinem Scratchpad, UTF-8): worum es geht, der Wortlaut der Person, die betroffenen Dateien mit Pfaden, bei Code der Diff im Text, und was du selbst nicht geprüft hast.
3. **Aufrufen** mit Bash, im Projektordner, mit `run_in_background`:
   ```
   node "<skripte>/gemini-frage.js" --titel "<kurz>" --frage "<frage-datei>" --protokoll "<pfad>.md"
   node "<skripte>/codex-frage.js"   --titel "<kurz>" --frage "<frage-datei>" --protokoll "<pfad>.md"
   ```
   `<skripte>` ist der absolute Pfad aus dem Abschnitt oben. Pfade immer in Anführungszeichen, weil Benutzerordner oft Leerzeichen enthalten.
   `--protokoll` ist optional. Damit landen Frage und Antwort unverändert in dieser Datei. Statt `--frage` geht für Kurzes auch `--text "…"`.
4. **Warten,** bis der Hintergrund-Befehl fertig ist (nicht abfragen). Die Antwort steht in der Ausgabe und im Protokoll.
5. **Weitergeben:** Kernpunkte kurz wörtlich zitieren, nicht die ganze Antwort in den Chat kopieren. Funde im Code nachprüfen, bevor du sie übernimmst. Wo du anderer Meinung bist, sag es mit Begründung. Seid ihr euch uneinig, entscheidet die Person, und sie bekommt beide Sichten zu sehen.
6. **Limit melden:** Die Skripte geben am Ende „Verbrauch“ und das Rest-Limit aus. Diese Zeile an die Person weitergeben.

## Wichtige Schalter

| Schalter | Wirkung |
| --- | --- |
| `--stufe paket` | nur aus der Frage antworten, keine Projektdateien öffnen (am günstigsten) |
| `--stufe nachsuchen` | Standard: Frage zuerst, bei konkretem Verdacht höchstens 3 gezielte Zugriffe |
| `--stufe frei` | freie Suche im Projekt (für große Prüfungen, unklare Fehler) |
| `--weiter <ID>` | Gespräch fortsetzen (die ID steht in der Ausgabe); Nachfragen kosten so deutlich weniger |
| `--schnell` | günstigeres, schnelleres Modell für kurze Nachfragen |
| `--tief` (nur Codex) | stärkstes Modell, frisst viel Limit: nur auf ausdrücklichen Wunsch |
| `--schreiben` (nur Gemini) | Gemini darf Dateien ändern: nur nach Absprache, danach `git diff` prüfen |
| `--nur-limit` | nur das Limit abfragen, kostet nichts |

Das Modell nicht mit `--modell` erzwingen. Die Person wählt es im Prüfer-Fenster.

## Hinweise

- Während eine Frage läuft, keine Dateien im Projekt ändern. Das Gemini-Skript vergleicht den git-Stand vorher und nachher und meldet „ACHTUNG“ bei Abweichungen. Laufen zwei Fragen gleichzeitig, kann das andere Protokoll diese Meldung auslösen. Das ist dann harmlos.
- Jeder Aufruf hat Grundkosten. Mehrere kleine Fragen lieber bündeln.
- Meldet ein Aufruf, dass das Modell nicht verfügbar ist, passt die Modellwahl nicht zum Abo der Person. Sie soll unter `/pruefer` ein anderes Modell wählen.
- Lange Rechenläufe mit Anzeige im Prüfer-Fenster: `node "<skripte>/lauf.js" --titel "…" --dauer <Minuten> --log "<log.txt>" -- <befehl …>` (der Befehl muss eine `.exe` oder `node …` sein, keine `.cmd`).
