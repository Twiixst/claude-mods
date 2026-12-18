---
name: pruefer-einrichten
description: Richtet die Mod „Prüfer“ ein, damit Claude Gemini (Antigravity CLI) und ChatGPT (Codex CLI) als Zweitmeinung fragen kann. Nutzen, wenn jemand den Prüfer, Gemini/Antigravity oder Codex/ChatGPT für Claude einrichten, installieren oder reparieren will, oder wenn ein Aufruf von gemini-frage.js oder codex-frage.js scheitert, weil etwas fehlt.
---

# Prüfer einrichten

Ziel: Am Ende liegen die Hilfsskripte in `~/.claude/gemini-frage/` und `~/.claude/codex-frage/`, mindestens eine der beiden CLIs ist installiert und angemeldet, und die Testabfrage klappt. Gemini und Codex sind unabhängig voneinander: Wer nur eins davon hat, richtet nur das ein.

Arbeite die Schritte der Reihe nach ab und sage nach jedem Schritt kurz, was du gefunden oder gemacht hast. Passwörter und Anmeldungen macht immer die Person selbst, in einem eigenen Terminal. Du nennst ihr den Befehl und wartest, bis sie „fertig“ sagt.

Nach jeder Installation mit `winget` oder `npm` sind neue Programme erst in einem **neuen** Terminal bekannt. Findest du ein gerade installiertes Programm nicht, bitte die Person, die Claude-App ganz zu schließen und neu zu öffnen, und dann in einem neuen Chat weiterzumachen.

Diese Einrichtung nach jedem Update der Mod einmal wiederholen. Schritt 2 holt dann die neuen Skripte.

## 1. Node.js

`node --version` ausführen. Fehlt Node (oder ist es älter als 18), der Person anbieten:

```powershell
winget install OpenJS.NodeJS.LTS
```

Danach die Claude-App einmal ganz schließen und neu öffnen, damit `node` gefunden wird.

## 2. Hilfsskripte kopieren

Die Skripte liegen in diesem Plugin, zwei Ordner über diesem Skill: `<Basisordner dieses Skills>/../../skripte/`. Das Fenster `/pruefer` braucht eine Kopie an einem festen Ort, weil sich der Plugin-Ordner mit jedem Update ändert. Kopiere sie so:

- `gemini-frage.js` und `lauf.js` → `~/.claude/gemini-frage/`
- `codex-frage.js` → `~/.claude/codex-frage/`

Lege die Ordner an, falls es sie noch nicht gibt. Bereits vorhandene Dateien in diesen Ordnern (z. B. `verlauf.jsonl`, `einstellungen.json`, `limit.json`) bleiben unangetastet: Überschreibe nur die drei `.js`-Dateien. Prüfe danach jede mit `node --check`.

Unter Windows ist `~` der Benutzerordner (`%USERPROFILE%`). Ist `CLAUDE_CONFIG_DIR` gesetzt, liegt alles dort statt in `~/.claude`.

## 3. Gemini über die Antigravity CLI (optional)

1. `agy --version` ausführen. Fehlt es:
   ```powershell
   winget install Google.AntigravityCLI
   ```
   Die Antigravity-App allein reicht nicht, es braucht die CLI `agy`. Liefert winget sie nicht, gibt es den Installer auf https://antigravity.google/docs/getting-started (Reiter „CLI“).
2. Anmelden: Die Person öffnet selbst ein **neues** Terminal und tippt `agy login`. Der Browser öffnet sich, dort meldet sie sich mit ihrem Google-Konto an.
3. Test (kostet kein Modell-Limit, fragt nur `/usage` ab):
   ```
   node ~/.claude/gemini-frage/gemini-frage.js --nur-limit
   ```
   Klappt es, steht dort eine Zeile „Limit Gemini: …“.
4. Modell-Liste holen (kostet nichts): `node ~/.claude/gemini-frage/gemini-frage.js --modelle`
5. Echter Test (kostet ein wenig Gemini-Limit, vorher kurz Bescheid sagen):
   ```
   node ~/.claude/gemini-frage/gemini-frage.js --titel "Test" --text "Antworte nur mit OK." --schnell --stufe paket
   ```
   Meldet Gemini, dass das Modell nicht verfügbar ist (die größeren Modelle gibt es nicht in jedem Abo), unter `/pruefer` ein anderes wählen und den Test wiederholen.

Wird `agy` trotz Installation nicht gefunden, kann die Person den Pfad in der Umgebungsvariable `AGY_PFAD` angeben.

## 4. ChatGPT über die Codex CLI (optional)

1. `codex --version` ausführen. Fehlt es:
   ```powershell
   npm install -g @openai/codex
   ```
   Meldet PowerShell „Ausführung von Skripts ist auf diesem System deaktiviert“, stattdessen `npm.cmd install -g @openai/codex` und später `codex.cmd` statt `codex` verwenden.
2. Anmelden: Die Person öffnet selbst ein **neues** Terminal, tippt `codex login` (bzw. `codex.cmd login`) und meldet sich mit ihrem ChatGPT-Konto an. Ein ChatGPT-Abo reicht, ein API-Schlüssel ist nicht nötig.
3. Prüfen: `codex login status` muss eine Anmeldung zeigen.
4. Echter Test (kostet ein wenig Codex-Limit, vorher kurz Bescheid sagen):
   ```
   node ~/.claude/codex-frage/codex-frage.js --titel "Test" --text "Antworte nur mit OK." --schnell
   ```
   Kommt „OK“ zurück, läuft alles. Meldet Codex, dass das Modell nicht verfügbar ist, unter `/pruefer` ein anderes Modell wählen (das hängt vom Abo ab) und den Test wiederholen. Scheitert es an der Sandbox, steht in `~/.codex/config.toml` unter `[windows]` vielleicht `sandbox = "elevated"`, ohne dass die Einrichtung dafür gemacht wurde. Dann den Eintrag entfernen oder auf `"unelevated"` setzen. Ohne Eintrag nimmt das Skript `unelevated`.

   `--nur-limit` liest danach das Limit aus Codex' eigenen Sitzungsdateien und kostet nichts. Vor der ersten echten Frage gibt es dort noch nichts.

Wird `codex` nicht gefunden, kann die Person den Pfad in `CODEX_PFAD` angeben.

## 5. Modelle wählen

Ohne eigene Wahl nehmen die Skripte ihre Standard-Modelle. Welche Modelle ein Konto wirklich hat, hängt vom Abo ab. In der Claude-App `/pruefer` eingeben: Im Fenster lassen sich Modell und Denkstufe für Gemini und Codex auswählen. Die Wahl landet in `einstellungen.json`.

## 6. Abschluss

Sag der Person, was jetzt geht:

- `/pruefer` öffnet das Prüfer-Fenster (Limits, laufende Fragen, Verlauf, Modellwahl).
- Sie kann jederzeit sagen: „Lass Gemini drüberschauen“ oder „Frag Codex nach einer Zweitmeinung“. Dann gilt der Skill `zweitmeinung`.
- Mit der Mod „verbrauch“ erscheint in deren Detailfenster eine Prüfer-Kachel mit beiden Limits.

Falls `/pruefer` noch nicht bekannt ist: Die Claude-App einmal neu starten.
