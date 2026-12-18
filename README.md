# Claude-Mods

Mods für die Claude-App (Claude Code, Code-Tab) und Claude Code im Terminal.

| Mod | Was sie macht |
| --- | --- |
| **verbrauch** | Leiste über dem Eingabefeld: Tokens, geschätzte Kosten, 5-Stunden- und Wochenlimit mit Prognose, Chat-Länge, Cache-Uhr. Mit „Komprimieren“, „Warm halten“ und dem Detailfenster `/verbrauch`. Läuft sofort, ohne Einrichtung. [Mehr](plugins/verbrauch/README.md) |
| **pruefer** | Claude fragt Gemini (Antigravity) und ChatGPT (Codex) nach einer Zweitmeinung. Das Fenster `/pruefer` zeigt Limits, laufende Fragen, Verlauf und die Modellwahl. Braucht Antigravity CLI und/oder Codex CLI. [Mehr](plugins/pruefer/README.md) |
| **loeschschutz** | Fragt nach, bevor Claude Dateien endgültig löscht. |

Die Mods sind unabhängig voneinander. Installierst du beide, „verbrauch“ und „pruefer“, zeigt das Detailfenster von „verbrauch“ zusätzlich eine Prüfer-Kachel mit den Limits von Gemini und Codex.

## Installieren

### Am einfachsten: Claude fragen

Voraussetzung: die Claude-App (Desktop) in einer aktuellen Version, mit einem Chat im **Code**-Tab auf deinem eigenen Rechner.

1. Kopiere diesen Satz in einen Chat im Code-Tab:

   > Installiere mir die Mods verbrauch und pruefer aus https://github.com/Twiixst/claude-mods (Marketplace „meine-mods“) für meinen Benutzer.

   Willst du nur die Verbrauchsleiste, lass „und pruefer“ weg.
2. Danach die Claude-App einmal ganz schließen und neu öffnen, dann einen **neuen** Chat beginnen. Erst dort sind die Mods aktiv.
3. Für den Prüfer im neuen Chat sagen: **„Richte mir den Prüfer ein.“**

Klappt Schritt 1 nicht, nimm den Weg von Hand.

### Von Hand in der Claude-App

1. Klick im Code-Tab auf **+** neben dem Eingabefeld → **Plugins**. Je nach App-Version heißt es dort „Add marketplace“ oder „Browse plugins / Manage plugins“.
2. Als Marketplace `Twiixst/claude-mods` hinzufügen.
3. Aus dem Marketplace **meine-mods** die Plugins `verbrauch` (und bei Bedarf `pruefer`, `loeschschutz`) für deinen Benutzer installieren.
4. App neu starten, neuen Chat öffnen. Die Leiste erscheint über dem Eingabefeld.

### Im Terminal (Claude Code)

```
/plugin install verbrauch --marketplace Twiixst/claude-mods
/plugin install pruefer --marketplace Twiixst/claude-mods
```

Falls gefragt wird: „Add marketplace?“ mit `y` bestätigen, dann den Bereich **user** wählen.

Oder in zwei Schritten (geht auch in älteren Versionen):

```
/plugin marketplace add Twiixst/claude-mods
/plugin install verbrauch@meine-mods
/plugin install pruefer@meine-mods
```

## Prüfer einrichten (Gemini / ChatGPT)

Nach der Installation, in einem neuen Chat, zu Claude sagen: **„Richte mir den Prüfer ein.“** Claude prüft Node.js, kopiert die Hilfsskripte und testet die Verbindung. Die Anmeldung machst du selbst, in einem **neuen** Terminal (nach jeder Installation ein neues öffnen):

| Für | Installieren | Anmelden (im Terminal) |
| --- | --- | --- |
| Node.js (Pflicht für den Prüfer) | `winget install OpenJS.NodeJS.LTS` | – |
| Gemini | `winget install Google.AntigravityCLI` | `agy login`, mit Google-Konto anmelden |
| ChatGPT | `npm install -g @openai/codex` | `codex login`, mit ChatGPT-Konto anmelden |

Die Antigravity-App allein reicht nicht, es braucht die CLI `agy`. Blockiert PowerShell `npm` oder `codex` („Ausführung von Skripts … deaktiviert“), nimm `npm.cmd` bzw. `codex.cmd`. Eins von beiden reicht. Danach geht zum Beispiel: „Lass Gemini drüberschauen“ oder „Frag Codex nach einer Zweitmeinung zu diesem Plan“.

## Aktualisieren und entfernen

- Updates: **+** → **Plugins** → beim Marketplace `meine-mods` aktualisieren, oder `/plugin marketplace update meine-mods`. Nach einem Update des Prüfers einmal „Richte mir den Prüfer ein“ sagen, damit auch die Hilfsskripte neu kopiert werden.
- Ausschalten: in `~/.claude/settings.json` unter `enabledPlugins` den Eintrag (z. B. `"verbrauch@meine-mods"`) auf `false` setzen, oder im Plugin-Menü deaktivieren.

## Hinweise

- Die Euro-Beträge der Verbrauchsleiste sind nur eine **Schätzung** nach der öffentlichen Preisliste. Mit einem Claude-Abo zahlst du nicht pro Token. Bei dir zählt das Limit.
- Alles läuft lokal. Die Mods senden nichts nach außen. Nur wenn Claude Gemini oder Codex fragt, geht diese Frage an Google bzw. OpenAI, über dein eigenes Konto.
- Codex läuft beim Prüfen technisch gesperrt nur lesend. Gemini wird angewiesen, nichts zu ändern, und Änderungen werden gemeldet. Eine harte Sperre ist das aber nicht (Details im [Prüfer-README](plugins/pruefer/README.md)).
- Getestet unter Windows. macOS und Linux sollten gehen, sind aber nicht ausprobiert.
