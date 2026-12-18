import type { Register } from 'claude-code'

// Löschschutz: before Claude runs a shell command that deletes files for good
// (not into the recycle bin), the call is put to the person in the normal
// permission dialog, with what the command would hit. A `tool.check` hook's
// `ask` always goes to a person, even in auto mode.

const STORE_OFF = 'off'
const MAX_TARGETS = 8

// Commands that delete permanently, at command position.
const DELETE_NAMES = [
  'remove-item', 'ri', 'rm', 'del', 'erase', 'rd', 'rmdir', // PowerShell + cmd + Bash
  'unlink', 'shred', // Bash
  'clear-recyclebin', // empties the recycle bin
  'format-volume', 'clear-disk', 'remove-partition', 'format', // whole drives
]
// Flags of the form /s /q belong to cmd's commands, not to Bash paths.
const CMD_STYLE = new Set(['del', 'erase', 'rd', 'rmdir', 'format'])
// PowerShell parameters whose value is not a path to delete.
const VALUE_PARAMS = new Set(['-include', '-exclude', '-filter', '-credential', '-stream', '-erroraction', '-ea', '-confirm'])

const POS = String.raw`(?:^|[\n;|&({]|\/[ck]\s|\s-c(?:ommand)?\s)\s*(?:sudo\s+|&\s*|\.\s+)?["']?`
const NAME_RE = new RegExp(
  `${POS}(${DELETE_NAMES.join('|')})(?:\\.exe)?(?=[\\s"';)}|&]|$)([^\\n;|&)}]*)`,
  'gi',
)
const GIT_RE = new RegExp(`${POS}git(?:\\.exe)?\\s([^\\n;|&)}]*)`, 'gi')
const FIND_DELETE_RE = new RegExp(`${POS}find\\s[^\\n;|&]*\\s(?:-delete\\b|-exec\\s+rm\\b)`, 'i')
const DOTNET_RE = /\[(?:System\.)?IO\.(?:File|Directory)\]::Delete\s*\(|FileSystem\]::Delete(?:File|Directory)\s*\(|\.Delete\s*\(\s*(?:\$true)?\s*\)/i

export type Hit = { what: string; targets: string[] }

/** The permanent deletions in a shell command, or [] when there are none. */
export function analyze(command: string): Hit[] {
  const hits: Hit[] = []
  for (const m of command.matchAll(NAME_RE)) {
    const label = m[1] ?? ''
    const name = label.toLowerCase()
    const rest = m[2] ?? ''
    if (/-whatif\b/i.test(rest)) continue // a dry run deletes nothing
    if (name === 'clear-recyclebin') {
      hits.push({ what: 'Papierkorb endgültig leeren', targets: [] })
      continue
    }
    if (['format-volume', 'clear-disk', 'remove-partition', 'format'].includes(name)) {
      hits.push({ what: `${label}: löscht ein ganzes Laufwerk oder eine Partition`, targets: [] })
      continue
    }
    hits.push({ what: label, targets: targetsOf(name, rest) })
  }
  for (const m of command.matchAll(GIT_RE)) {
    const args = ` ${m[1]} `
    if (/\sclean\s/.test(args) && !/\s(?:-\w*n\w*|--dry-run)\s/.test(args)) {
      hits.push({ what: 'git clean: löscht Dateien, die nicht in Git sind', targets: [] })
    } else if (/\sreset\s/.test(args) && /\s--hard\s/.test(args)) {
      hits.push({ what: 'git reset --hard: verwirft alle nicht gespeicherten Änderungen', targets: [] })
    } else if (/\s(?:checkout|restore)\s/.test(args) && /\s\.\s/.test(args) && !/\s--staged\s/.test(args)) {
      hits.push({ what: 'git checkout/restore .: verwirft ungespeicherte Änderungen', targets: [] })
    }
  }
  if (FIND_DELETE_RE.test(command)) {
    hits.push({ what: 'find mit -delete', targets: [] })
  }
  if (DOTNET_RE.test(command) && !/SendToRecycleBin/i.test(command)) {
    hits.push({ what: '.NET Delete()', targets: [] })
  }
  return hits
}

function targetsOf(name: string, rest: string): string[] {
  const words = tokenize(rest)
  const out: string[] = []
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i] ?? ''
    if (w.startsWith('-')) {
      if (VALUE_PARAMS.has(w.toLowerCase().replace(/:.*$/, ''))) i += 1
      continue
    }
    if (CMD_STYLE.has(name) && /^\/[a-z]$/i.test(w)) continue
    out.push(w)
  }
  return out
}

function tokenize(text: string): string[] {
  const words: string[] = []
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const w = (m[1] ?? m[2] ?? m[3] ?? '').replace(/,$/, '').replace(/^["']+|["']+$/g, '')
    if (w !== '') words.push(w)
  }
  return words
}

/** An absolute path for a target, or null when it is a pattern or a variable. */
export function resolvePath(target: string, cwd: string, home: string | undefined): string | null {
  if (/[*?$]/.test(target)) return null
  let t = target
  if (/^\/[a-z]\//i.test(t)) t = `${t[1]}:${t.slice(2)}` // Git Bash /c/Users/...
  if (t === '~' || t.startsWith('~/') || t.startsWith('~\\')) {
    if (!home) return null
    t = home + t.slice(1)
  }
  if (/^[a-z]:[\\/]/i.test(t) || /^[\\/]{2}/.test(t) || t.startsWith('/')) return t
  return `${cwd.replace(/[\\/]+$/, '')}\\${t.replace(/^\.[\\/]/, '')}`
}

function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let n = bytes
  let i = -1
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i += 1
  }
  return `${n.toFixed(n < 10 ? 1 : 0)} ${units[i]}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'loeschschutz',
      description: 'Löschschutz an- oder ausschalten: /loeschschutz an | aus',
    })
    return next(e)
  })

  on('command.run', { command: 'loeschschutz' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'aus' || arg === 'off') await $.store.set(STORE_OFF, true)
    if (arg === 'an' || arg === 'on') await $.store.set(STORE_OFF, false)
    const off = (await $.store.get(STORE_OFF)) === true
    return {
      text: off
        ? 'Löschschutz ist AUS. Löschbefehle laufen ohne extra Rückfrage. Einschalten: /loeschschutz an'
        : 'Löschschutz ist AN. Vor jedem endgültigen Löschen fragt Claude dich. Ausschalten: /loeschschutz aus',
    }
  })

  for (const tool of ['Bash', 'PowerShell']) {
    on('tool.check', { tool }, async ($, e, next) => {
      const verdict = await next(e)
      if (verdict.decision === 'deny') return verdict
      if ((await $.store.get(STORE_OFF)) === true) return verdict

      const input = e.input as { command?: unknown } | null
      const command = typeof input?.command === 'string' ? input.command : ''
      const hits = analyze(command)
      if (hits.length === 0) return verdict

      const cwd = await $.session.cwd()
      const home = await $.env.get('USERPROFILE')
      const lines: string[] = []
      for (const hit of hits) {
        if (hit.targets.length === 0) {
          lines.push(`• ${hit.what}`)
          continue
        }
        for (const target of hit.targets.slice(0, MAX_TARGETS)) {
          const path = resolvePath(target, cwd, home)
          if (path === null) {
            lines.push(`• ${target} (Muster oder Variable, konnte ich nicht auflösen)`)
            continue
          }
          try {
            const st = await $.fs.stat(path)
            if (st.kind === 'dir') {
              const n = (await $.fs.list(path)).length
              lines.push(`• Ordner ${path} (${n} ${n === 1 ? 'Eintrag' : 'Einträge'} direkt darin, samt allem darunter)`)
            } else {
              lines.push(`• Datei ${path} (${size(st.size)})`)
            }
          } catch {
            lines.push(`• ${path} (nicht gefunden)`)
          }
        }
        if (hit.targets.length > MAX_TARGETS) lines.push(`• … und ${hit.targets.length - MAX_TARGETS} weitere`)
      }

      $.ui.toast('Löschschutz: Bitte bestätige das Löschen')
      return {
        decision: 'ask',
        reason: `Löschschutz: Dieser Befehl löscht endgültig, nicht in den Papierkorb.\n${lines.join('\n')}`,
      }
    }).catch(() => ({
      decision: 'ask',
      reason: 'Löschschutz konnte diesen Befehl nicht prüfen. Bitte selbst ansehen, bevor du ihn erlaubst.',
    }))
  }
}
