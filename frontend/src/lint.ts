import type { Project, ToolDef } from './types'

export interface Issue {
  level: 'error' | 'warn'
  text: string
}

const NAME_RE = /^[A-Za-z0-9_.-]{1,128}$/

export function lintTool(t: ToolDef, all: ToolDef[]): Issue[] {
  const out: Issue[] = []
  if (!NAME_RE.test(t.name)) out.push({ level: 'error', text: 'Tool names may only use letters, digits, _ - and . (1 to 128 chars).' })
  if (all.filter((x) => x.name === t.name).length > 1) out.push({ level: 'error', text: `Another tool is also called "${t.name}".` })
  if (!t.description.trim()) out.push({ level: 'warn', text: 'Add a description. The model reads it to decide when to call this tool.' })
  else if (t.description.trim().length < 20) out.push({ level: 'warn', text: 'The description is very short. Say what the tool does and when to use it.' })
  const seen = new Set<string>()
  for (const p of t.params) {
    if (!p.name.trim()) out.push({ level: 'error', text: 'A parameter has no name.' })
    else if (seen.has(p.name)) out.push({ level: 'error', text: `Parameter "${p.name}" is defined twice.` })
    seen.add(p.name)
    if (p.type === 'enum' && p.enumValues.length === 0) out.push({ level: 'error', text: `Enum parameter "${p.name}" needs at least one value.` })
    if (p.name && !p.description.trim()) out.push({ level: 'warn', text: `Parameter "${p.name}" has no description.` })
  }
  const outSeen = new Set<string>()
  for (const f of t.output) {
    if (!f.name.trim()) out.push({ level: 'error', text: 'An output field has no name.' })
    else if (outSeen.has(f.name)) out.push({ level: 'error', text: `Output field "${f.name}" is defined twice.` })
    outSeen.add(f.name)
  }
  if (t.annotations.readOnlyHint && t.annotations.destructiveHint)
    out.push({ level: 'warn', text: 'A read only tool cannot also be destructive.' })
  return out
}

export function lintProject(p: Project): Issue[] {
  const out: Issue[] = []
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(p.server.basePackage))
    out.push({ level: 'warn', text: 'Base package should look like org.example (lower case, dot separated).' })
  if (p.tools.length === 0) out.push({ level: 'warn', text: 'The server has no tools yet.' })
  return out
}

/** Same rules as the Java generator, so the UI can predict class names. */
export function pascal(raw: string): string {
  const words: string[] = []
  let cur = ''
  for (const c of raw) {
    if (!/[A-Za-z0-9]/.test(c)) {
      if (cur) words.push(cur)
      cur = ''
      continue
    }
    if (/[A-Z]/.test(c) && cur && /[a-z]/.test(cur[cur.length - 1])) {
      words.push(cur)
      cur = ''
    }
    cur += c
  }
  if (cur) words.push(cur)
  const out = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Tool'
  return /^[0-9]/.test(out) ? 'T' + out : out
}
