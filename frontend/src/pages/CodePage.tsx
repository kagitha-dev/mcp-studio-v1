import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { StudioContext } from '../App'
import { api } from '../api'
import { CodeBlock, languageOf } from '../components/Code'
import { DownloadIcon, Hammer } from '../components/Icons'
import type { GeneratedFile, WorkspaceInfo } from '../types'

export default function CodePage({ ctx }: { ctx: StudioContext }) {
  const { project, build, startBuild, flush } = ctx
  const [files, setFiles] = useState<GeneratedFile[]>([])
  const [path, setPath] = useState<string>('')
  const [ws, setWs] = useState<WorkspaceInfo | null>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null)
  const [editing, setEditing] = useState<{ path: string; content: string; original: string } | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  const refreshWs = useCallback(() => {
    api.workspace(project.id).then(setWs).catch(() => undefined)
  }, [project.id])

  useEffect(() => {
    api.previewServer(project).then((f) => {
      setFiles(f)
      setPath((cur) => (f.some((x) => x.path === cur) ? cur : f.find((x) => x.path.endsWith('Tool.java'))?.path ?? f[0]?.path ?? ''))
    })
  }, [project])

  useEffect(refreshWs, [refreshWs, build.state])

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight)
  }, [build.lines.length])

  const file = files.find((f) => f.path === path)

  // user owned files are edited in the workspace copy
  useEffect(() => {
    setEditing(null)
    if (!file || file.owner !== 'user') return
    api.readFile(project.id, file.path).then((r) => {
      if (r.exists && r.content != null) setEditing({ path: file.path, content: r.content, original: r.content })
    })
  }, [file?.path, file?.owner, project.id, ws?.exists])

  const tree = useMemo(() => {
    const groups = new Map<string, GeneratedFile[]>()
    for (const f of files) {
      const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '(project root)'
      groups.set(dir, [...(groups.get(dir) ?? []), f])
    }
    return [...groups.entries()].sort(([a], [b]) => (a === '(project root)' ? -1 : b === '(project root)' ? 1 : a.localeCompare(b)))
  }, [files])

  const sync = async () => {
    try {
      await flush()
      const r = await api.sync(project.id)
      setMessage({
        kind: 'ok',
        text: `Wrote ${r.written.length} generated files to ${r.dir}. Kept ${r.kept.length} of your files.` +
          (r.removed.length ? ` Removed: ${r.removed.join(', ')}.` : ''),
      })
      refreshWs()
    } catch (e) {
      setMessage({ kind: 'err', text: (e as Error).message })
    }
  }

  const saveUserFile = async () => {
    if (!editing) return
    try {
      await api.writeFile(project.id, editing.path, editing.content)
      setEditing({ ...editing, original: editing.content })
      setMessage({ kind: 'ok', text: `Saved ${editing.path.split('/').pop()}. Build again to use it.` })
    } catch (e) {
      setMessage({ kind: 'err', text: (e as Error).message })
    }
  }

  const dirty = editing && editing.content !== editing.original

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="panel panel-pad row wrap" style={{ gap: 12 }}>
        <div className="col grow" style={{ gap: 2 }}>
          <h2 style={{ fontSize: 16 }}>Server project</h2>
          <span className="small muted">
            Workspace: <span className="mono">{ws?.dir ?? '...'}</span>
            {ws && (ws.jarExists ? ` · jar built ${ws.jarModified ? new Date(ws.jarModified).toLocaleString() : ''}` : ' · not built yet')}
          </span>
        </div>
        <button className="btn" onClick={sync}>
          Write to workspace
        </button>
        <button className="btn" disabled={build.state === 'running'} onClick={() => startBuild(false).catch((e) => setMessage({ kind: 'err', text: e.message }))}>
          <Hammer size={14} /> {build.state === 'running' ? 'Building...' : 'Build jar'}
        </button>
        <a className="btn" href={api.downloadUrl(project.id)}>
          <DownloadIcon size={14} /> Download .zip
        </a>
      </div>

      {message && (
        <div className={`notice ${message.kind}`} role="status">
          <div className="row">
            <span className="grow">{message.text}</span>
            <button className="btn sm" onClick={() => setMessage(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      <div className="grid-cols" style={{ alignItems: 'stretch' }}>
        <nav className="panel" style={{ flex: '1 1 260px', minWidth: 0, padding: 10, alignSelf: 'flex-start' }} aria-label="Files">
          {tree.map(([dir, fs]) => (
            <div key={dir} style={{ marginBottom: 10 }}>
              <div className="small muted mono" style={{ padding: '4px 6px', wordBreak: 'break-all' }}>
                {dir}
              </div>
              {fs.map((f) => (
                <button
                  key={f.path}
                  className={`list-item ${f.path === path ? 'active' : ''}`}
                  style={{ minHeight: 34, padding: '6px 8px', marginBottom: 4, flexDirection: 'row', alignItems: 'center' }}
                  onClick={() => setPath(f.path)}
                >
                  <span className="mono small grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {f.path.split('/').pop()}
                  </span>
                  {f.owner === 'user' && <span className="chip warn">yours</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <section className="code-panel" style={{ flex: '4 1 520px', minHeight: 600 }} aria-label="File">
          {file && (
            <>
              <div className="code-meta" style={{ paddingTop: 12 }}>
                <span className={`owner ${file.owner}`}>{file.owner === 'user' ? 'YOUR CODE' : 'GENERATED'}</span>
                <span className="mono grow" style={{ color: '#e3e7ee' }}>
                  {file.path}
                </span>
                {file.owner === 'user' && editing && (
                  <>
                    {dirty && <span style={{ color: '#f3c58d' }}>Unsaved</span>}
                    <button className="btn sm primary" disabled={!dirty} onClick={saveUserFile}>
                      Save
                    </button>
                  </>
                )}
                <button className="btn sm ghost-dark" onClick={() => navigator.clipboard.writeText(editing?.content ?? file.content)}>
                  Copy
                </button>
              </div>
              {file.owner === 'user' && !editing && (
                <div className="notice info" style={{ margin: 12 }}>
                  This is your file. Click <b>Write to workspace</b> once, then edit your business logic right here.
                </div>
              )}
              {file.owner === 'user' && editing ? (
                <textarea
                  className="code-editor"
                  spellCheck={false}
                  aria-label={`Edit ${file.path}`}
                  value={editing.content}
                  onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                      e.preventDefault()
                      saveUserFile()
                    }
                    if (e.key === 'Tab') {
                      e.preventDefault()
                      const t = e.currentTarget
                      const a = t.selectionStart
                      const v = t.value.slice(0, a) + '    ' + t.value.slice(t.selectionEnd)
                      setEditing({ ...editing, content: v })
                      requestAnimationFrame(() => t.setSelectionRange(a + 4, a + 4))
                    }
                  }}
                />
              ) : (
                <CodeBlock code={file.content} language={languageOf(file.path)} />
              )}
            </>
          )}
        </section>
      </div>

      {build.state !== 'idle' && (
        <section className="panel" aria-label="Build output">
          <div className="panel-head">
            <h2 className="grow">Build output</h2>
            <span className={`chip ${build.state === 'success' ? 'ok' : build.state === 'failed' ? 'err' : 'neutral'}`}>
              {build.state === 'running' ? 'Running' : build.state === 'success' ? `Success in ${((build.durationMs ?? 0) / 1000).toFixed(1)} s` : 'Failed'}
            </span>
          </div>
          {build.state === 'success' && build.jar && (
            <div className="notice ok" style={{ margin: '10px 14px 0' }}>
              Built <span className="mono">{build.jar}</span>. Open the Inspector to run it.
            </div>
          )}
          <div className="log" ref={logRef} style={{ maxHeight: 320 }}>
            {build.lines.map((l, i) => (
              <div key={i} className={`line ${/\[ERROR\]|BUILD FAILURE|Could not run/.test(l) ? 'warn' : ''}`}>
                <span className="txt">{l}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
