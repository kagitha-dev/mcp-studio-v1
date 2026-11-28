import { useEffect, useState } from 'react'
import type { StudioContext } from '../App'
import { api } from '../api'
import { CodeBlock, languageOf } from '../components/Code'
import type { GeneratedFile } from '../types'

export default function ClientPage({ ctx }: { ctx: StudioContext }) {
  const { project } = ctx
  const [files, setFiles] = useState<GeneratedFile[]>([])
  const [path, setPath] = useState('')

  useEffect(() => {
    api.previewClient(project).then((f) => {
      setFiles(f)
      setPath((cur) => (f.some((x) => x.path === cur) ? cur : f[0]?.path ?? ''))
    })
  }, [project])

  const file = files.find((f) => f.path === path)

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="panel panel-pad col" style={{ gap: 6 }}>
        <h2 style={{ fontSize: 16 }}>Typed Java client</h2>
        <p className="muted" style={{ margin: 0 }}>
          A ready to use client for <span className="mono">{project.server.name}</span>: it starts the server over stdio and gives you one Java
          method per tool, so you never build argument maps by hand. It wraps the SDK's <span className="mono">McpSyncClient</span>, and{' '}
          <span className="mono">raw()</span> gives you the full client when you need more.
        </p>
      </div>
      <section className="code-panel" style={{ minHeight: 560 }}>
        <div className="code-tabs">
          {files.map((f) => (
            <button key={f.path} className={`code-tab ${f.path === path ? 'active' : ''}`} onClick={() => setPath(f.path)}>
              {f.path.split('/').pop()}
              {f.owner === 'user' && <span className="tag">example</span>}
            </button>
          ))}
        </div>
        {file && (
          <>
            <div className="code-meta">
              <span className="mono grow">{file.path}</span>
              <button className="btn sm ghost-dark" onClick={() => navigator.clipboard.writeText(file.content)}>
                Copy
              </button>
            </div>
            <CodeBlock code={file.content} language={languageOf(file.path)} />
          </>
        )}
      </section>
    </div>
  )
}
