# Prüfer

Ein Fenster in der Claude-App (Befehl `/pruefer`, oder der Knopf „Prüfer ↗“ im Detailfenster der Mod „verbrauch“). Dazu kommen zwei Skills, mit denen Claude Gemini und ChatGPT als Zweitmeinung fragt.

Das Fenster zeigt:
- ob **Gemini** (über die Antigravity CLI `agy`) oder **Codex** (ChatGPT über die Codex CLI) gerade für Claude arbeitet: Zeit, Modell, was gerade gelesen wird, Tokens
- das Nutzungslimit von Antigravity und Codex (5 Stunden und Woche)
- die Modellwahl für normale und schnelle Fragen (Modell und Denkstufe getrennt)
- laufende Rechenläufe (`lauf.js`) mit Zeit, Fortschritt und Warnungen
- die Aufrufe von heute mit Links zu Protokoll und Log

## Was dazugehört

| Teil | Wozu |
| --- | --- |
| `hooks/` | das Fenster selbst |
| `skripte/gemini-frage.js` | fragt Gemini über `agy` (Lese-Modus, Protokoll, Limit) |
| `skripte/codex-frage.js` | fragt ChatGPT über `codex exec` (Lese-Modus, Protokoll, Limit) |
| `skripte/lauf.js` | startet lange Rechenläufe mit Anzeige im Fenster |
| Skill `pruefer-einrichten` | Claude richtet alles ein: Skripte kopieren, CLIs prüfen, Testabfrage |
| Skill `zweitmeinung` | wie Claude Gemini oder Codex fragt und die Antwort weitergibt |

## Einrichten

Nach der Installation der Mod einfach zu Claude sagen:

> Richte mir den Prüfer ein.

Claude geht dann den Skill `pruefer-einrichten` durch. Was du selbst tun musst:

1. **Node.js**, falls noch nicht da: `winget install OpenJS.NodeJS.LTS`
2. **Für Gemini:** Antigravity CLI installieren (`winget install Google.AntigravityCLI`), dann in einem neuen Terminal `agy login` und mit dem Google-Konto anmelden. Die Antigravity-App allein reicht nicht.
3. **Für ChatGPT:** Codex CLI installieren (`npm install -g @openai/codex`), dann in einem Terminal `codex login` und mit dem ChatGPT-Konto anmelden.

Du brauchst nicht beides: Gemini allein oder Codex allein reicht auch.

Danach: „Lass Gemini drüberschauen“ oder „Frag Codex nach einer Zweitmeinung“.

## Lesen und Schreiben

Codex läuft technisch gesperrt nur lesend (`--sandbox read-only`). Gemini läuft im Modus `auto`, damit es im Projekt suchen kann. Es wird angewiesen, nichts zu ändern, und das Skript vergleicht den git-Stand vorher und nachher. Weicht er ab, steht „ACHTUNG“ im Ergebnis. Eine harte Sperre ist das nicht. Mit `--streng` läuft Gemini im strengen Lese-Modus, kann dann aber nicht suchen.

## Dateien und Datenschutz

Die Mod liest nur lokale Dateien in `~/.claude/gemini-frage/`, `~/.claude/codex-frage/` und `~/.codex/models_cache.json`. Geschrieben werden sie von den Skripten. Ein Modell wird nur gefragt, wenn Claude ein Skript aufruft. Der Knopf „Jetzt abfragen“ im Fenster ruft nur `/usage` ab und kostet kein Limit. Frage und Antwort gehen an Google bzw. OpenAI, über das Konto, mit dem du in `agy` bzw. `codex` angemeldet bist.
