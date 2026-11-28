import type { ReactNode } from 'react'

const JAVA_KW =
  'abstract|assert|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|if|implements|import|instanceof|int|interface|long|native|new|package|private|protected|public|return|short|static|super|switch|synchronized|this|throw|throws|transient|try|void|volatile|while|true|false|null|record|var|yield'

const RULES: Record<string, { re: RegExp; classes: (string | null)[] }> = {
  java: {
    re: new RegExp(
      `(//[^\\n]*|/\\*[\\s\\S]*?\\*/)|("""[\\s\\S]*?"""|"(?:\\\\.|[^"\\\\\\n])*")|(@[A-Za-z]\\w*)|\\b(\\d+(?:\\.\\d+)?[LlDdFf]?)\\b|\\b(${JAVA_KW})\\b|\\b([A-Z][A-Za-z0-9_]*)\\b`,
      'g',
    ),
    classes: ['tok-c', 'tok-s', 'tok-a', 'tok-n', 'tok-k', 'tok-t'],
  },
  json: {
    re: /("(?:\\.|[^"\\])*")(?=\s*:)|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    classes: ['tok-key', 'tok-s', 'tok-k', 'tok-n'],
  },
  xml: {
    re: /(<!--[\s\S]*?-->)|(<\/?[\w.:-]+)|("[^"]*")|(\/?>)/g,
    classes: ['tok-c', 'tok-k', 'tok-s', 'tok-k'],
  },
}

export function highlight(code: string, language: string): ReactNode[] {
  const rule = RULES[language]
  if (!rule) return [code]
  const out: ReactNode[] = []
  const re = new RegExp(rule.re.source, 'g')
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(code)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++
      continue
    }
    if (m.index > last) out.push(code.slice(last, m.index))
    const g = m.slice(1).findIndex((x) => x !== undefined)
    const cls = g >= 0 ? rule.classes[g] : null
    out.push(cls ? <span key={i++} className={cls}>{m[0]}</span> : m[0])
    last = m.index + m[0].length
  }
  if (last < code.length) out.push(code.slice(last))
  return out
}

export function CodeBlock({ code, language, style }: { code: string; language: string; style?: React.CSSProperties }) {
  return (
    <pre className="code" style={style}>
      {highlight(code, language)}
    </pre>
  )
}

export function prettyJson(text: string | undefined | null): string {
  if (!text) return ''
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

export function languageOf(path: string): string {
  if (path.endsWith('.java')) return 'java'
  if (path.endsWith('.json')) return 'json'
  if (path.endsWith('.xml')) return 'xml'
  return 'text'
}
