import { useEffect, useMemo, useState } from 'react'
import type { StudioContext } from '../App'
import { api } from '../api'
import { CodeBlock, languageOf } from '../components/Code'
import { Down, Plus, Trash, Up } from '../components/Icons'
import { lintProject, lintTool, pascal } from '../lint'
import type { FieldDef, FieldType, GeneratedFile, ParamDef, ParamType, ToolAnnotations, ToolDef } from '../types'
import { FIELD_TYPES, PARAM_TYPES, newTool } from '../types'

function move<T>(list: T[], i: number, d: number): T[] {
  const j = i + d
  if (j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

const ANNOTATIONS: { key: keyof ToolAnnotations; label: string; hint: string }[] = [
  { key: 'readOnlyHint', label: 'readOnlyHint', hint: 'Does not change anything' },
  { key: 'destructiveHint', label: 'destructiveHint', hint: 'May delete or overwrite data' },
  { key: 'idempotentHint', label: 'idempotentHint', hint: 'Same call twice has the same effect' },
  { key: 'openWorldHint', label: 'openWorldHint', hint: 'Talks to the outside world' },
]

export default function Designer({ ctx }: { ctx: StudioContext }) {
  const { project, update } = ctx
  const [sel, setSel] = useState(0)
  const [files, setFiles] = useState<GeneratedFile[]>([])
  const [fileKey, setFileKey] = useState('Tool')
  const [genError, setGenError] = useState<string | null>(null)

  const idx = Math.min(sel, Math.max(0, project.tools.length - 1))
  const tool: ToolDef | undefined = project.tools[idx]

  // live preview: regenerate (debounced) whenever the project changes
  useEffect(() => {
    const t = window.setTimeout(() => {
      api
        .previewServer(project)
        .then((f) => {
          setFiles(f)
          setGenError(null)
        })
        .catch((e) => setGenError(e.message))
    }, 250)
    return () => window.clearTimeout(t)
  }, [project])

  const setTool = (fn: (t: ToolDef) => ToolDef) =>
    update((p) => ({ ...p, tools: p.tools.map((t, i) => (i === idx ? fn(t) : t)) }))
  const setParam = (i: number, patch: Partial<ParamDef>) =>
    setTool((t) => ({ ...t, params: t.params.map((p, k) => (k === i ? { ...p, ...patch } : p)) }))
  const setField = (i: number, patch: Partial<FieldDef>) =>
    setTool((t) => ({ ...t, output: t.output.map((f, k) => (k === i ? { ...f, ...patch } : f)) }))

  const addTool = () => {
    let n = 1
    while (project.tools.some((t) => t.name === (n === 1 ? 'newTool' : `newTool${n}`))) n++
    update((p) => ({ ...p, tools: [...p.tools, newTool(n === 1 ? 'newTool' : `newTool${n}`)] }))
    setSel(project.tools.length)
  }
  const duplicateTool = () => {
    if (!tool) return
    update((p) => ({ ...p, tools: [...p.tools, { ...structuredClone(tool), name: tool.name + 'Copy' }] }))
    setSel(project.tools.length)
  }
  const deleteTool = () => {
    if (!tool || !confirm(`Delete tool "${tool.name}"? Your HandlerImpl file is kept in removed-handlers/.`)) return
    update((p) => ({ ...p, tools: p.tools.filter((_, i) => i !== idx) }))
    setSel(Math.max(0, idx - 1))
  }

  const issues = useMemo(() => (tool ? lintTool(tool, project.tools) : []), [tool, project.tools])
  const projectIssues = useMemo(() => lintProject(project), [project])

  // code tabs for the selected tool
  const c = tool ? pascal(tool.name) : ''
  const tabs = useMemo(() => {
    const pick = (suffix: string) => files.find((f) => f.path.endsWith('/' + suffix))
    const list: { key: string; file?: GeneratedFile }[] = tool
      ? [
          { key: 'Tool', file: pick(`${c}Tool.java`) },
          { key: 'Input', file: pick(`${c}Input.java`) },
          { key: 'Output', file: pick(`${c}Output.java`) },
          { key: 'Handler', file: pick(`${c}Handler.java`) },
          { key: 'HandlerImpl', file: pick(`${c}HandlerImpl.java`) },
          { key: 'Registry', file: pick('ToolRegistry.java') },
        ]
      : [{ key: 'Registry', file: pick('ToolRegistry.java') }]
    const app = files.find((f) => f.path.endsWith('Application.java'))
    list.push({ key: 'Main', file: app })
    return list.filter((x) => x.file)
  }, [files, tool, c])
  const current = tabs.find((t) => t.key === fileKey) ?? tabs[0]

  const s = project.server
  const setServer = (patch: Partial<typeof s>) => update((p) => ({ ...p, server: { ...p.server, ...patch } }))

  return (
    <div className="grid-cols">
      {/* Left column: tools and server info */}
      <section className="col" style={{ flex: '1 1 230px', minWidth: 0, gap: 16 }}>
        <div className="panel panel-pad col">
          <div className="row">
            <h2 className="grow" style={{ fontSize: 14 }}>
              Tools <span className="muted small">({project.tools.length})</span>
            </h2>
            <button className="btn sm" onClick={addTool}>
              <Plus size={14} /> New tool
            </button>
          </div>
          {project.tools.length === 0 && <div className="muted small">No tools yet. Add one to start.</div>}
          {project.tools.map((t, i) => (
            <button key={i} className={`list-item ${i === idx ? 'active' : ''}`} onClick={() => setSel(i)}>
              <span className="mono" style={{ fontWeight: 500 }}>
                {t.name || '(unnamed)'}
              </span>
              <span className="small muted">
                {t.params.length} param{t.params.length === 1 ? '' : 's'} · {t.output.length ? 'structured' : 'text'} result
                {lintTool(t, project.tools).some((x) => x.level === 'error') ? ' · needs fixes' : ''}
              </span>
            </button>
          ))}
        </div>

        <div className="panel panel-pad col" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 14 }}>Server info</h2>
          <label className="field">
            Name
            <input className="input mono" value={s.name} onChange={(e) => setServer({ name: e.target.value })} />
          </label>
          <div className="row">
            <label className="field grow">
              Version
              <input className="input" value={s.version} onChange={(e) => setServer({ version: e.target.value })} />
            </label>
            <label className="field grow">
              Java
              <input className="input" value={s.javaVersion} onChange={(e) => setServer({ javaVersion: e.target.value })} />
            </label>
          </div>
          <label className="field">
            Base package
            <input className="input mono" value={s.basePackage} onChange={(e) => setServer({ basePackage: e.target.value })} />
          </label>
          <label className="field">
            MCP Java SDK version
            <input className="input mono" value={s.sdkVersion} onChange={(e) => setServer({ sdkVersion: e.target.value })} />
          </label>
          <label className="field">
            Instructions <span className="hint">sent to clients to explain the server</span>
            <textarea className="textarea" rows={3} value={s.description} onChange={(e) => setServer({ description: e.target.value })} />
          </label>
          {projectIssues.map((x, i) => (
            <div key={i} className="notice warn small">
              {x.text}
            </div>
          ))}
        </div>
      </section>

      {/* Middle: tool editor */}
      <section className="panel panel-pad col" style={{ flex: '3 1 440px', minWidth: 0, gap: 16 }}>
        {!tool ? (
          <div className="empty">
            <p>Design your first tool: its name, description, parameters and result.</p>
            <button className="btn primary" onClick={addTool}>
              <Plus size={14} /> New tool
            </button>
          </div>
        ) : (
          <>
            <div className="row wrap">
              <h2 className="grow" style={{ fontSize: 16 }}>
                Tool definition
              </h2>
              {issues.length === 0 ? (
                <span className="chip ok">Looks good</span>
              ) : (
                <span className={`chip ${issues.some((x) => x.level === 'error') ? 'err' : 'warn'}`}>
                  {issues.length} suggestion{issues.length === 1 ? '' : 's'}
                </span>
              )}
              <button className="btn sm" onClick={duplicateTool}>
                Duplicate
              </button>
              <button className="btn sm danger" onClick={deleteTool}>
                Delete
              </button>
            </div>

            <div className="row wrap" style={{ alignItems: 'flex-start' }}>
              <label className="field" style={{ flex: '1 1 220px' }}>
                Tool name
                <input className="input mono" value={tool.name} onChange={(e) => setTool((t) => ({ ...t, name: e.target.value.replace(/\s/g, '') }))} />
              </label>
              <label className="field" style={{ flex: '1 1 220px' }}>
                Title <span className="hint">optional, for humans</span>
                <input className="input" value={tool.title} onChange={(e) => setTool((t) => ({ ...t, title: e.target.value }))} />
              </label>
            </div>
            <label className="field">
              Description <span className="hint">the model reads this to decide when to call the tool</span>
              <textarea className="textarea" rows={2} value={tool.description} onChange={(e) => setTool((t) => ({ ...t, description: e.target.value }))} />
            </label>

            {/* Parameters */}
            <div className="col">
              <div className="row">
                <h3 className="section-title grow">Input parameters</h3>
                <button
                  className="btn sm dashed"
                  onClick={() =>
                    setTool((t) => ({
                      ...t,
                      params: [...t.params, { name: `param${t.params.length + 1}`, type: 'string', required: false, description: '', enumValues: [] }],
                    }))
                  }
                >
                  <Plus size={14} /> Add parameter
                </button>
              </div>
              {tool.params.length === 0 ? (
                <div className="muted small">No parameters. The tool takes no input.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th style={{ width: '22%' }}>Name</th>
                        <th style={{ width: '16%' }}>Type</th>
                        <th style={{ width: '10%' }}>Required</th>
                        <th>Description</th>
                        <th style={{ width: 104 }} aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {tool.params.map((p, i) => (
                        <tr key={i}>
                          <td>
                            <input className="input mono" aria-label="Parameter name" value={p.name} onChange={(e) => setParam(i, { name: e.target.value.replace(/\s/g, '') })} />
                          </td>
                          <td>
                            <select className="select" aria-label="Parameter type" value={p.type} onChange={(e) => setParam(i, { type: e.target.value as ParamType })}>
                              {PARAM_TYPES.map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input type="checkbox" aria-label="Required" checked={p.required} onChange={(e) => setParam(i, { required: e.target.checked })} />
                          </td>
                          <td>
                            <input className="input" aria-label="Parameter description" value={p.description} onChange={(e) => setParam(i, { description: e.target.value })} />
                            {p.type === 'enum' && (
                              <input
                                key={`enum-${idx}-${i}`}
                                className="input mono"
                                style={{ marginTop: 6 }}
                                aria-label="Enum values"
                                placeholder="Allowed values, comma separated"
                                defaultValue={p.enumValues.join(', ')}
                                onBlur={(e) => setParam(i, { enumValues: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) })}
                              />
                            )}
                          </td>
                          <td>
                            <div className="row" style={{ gap: 0 }}>
                              <button className="icon-btn" aria-label="Move up" onClick={() => setTool((t) => ({ ...t, params: move(t.params, i, -1) }))}>
                                <Up size={14} />
                              </button>
                              <button className="icon-btn" aria-label="Move down" onClick={() => setTool((t) => ({ ...t, params: move(t.params, i, 1) }))}>
                                <Down size={14} />
                              </button>
                              <button className="icon-btn" aria-label="Remove parameter" onClick={() => setTool((t) => ({ ...t, params: t.params.filter((_, k) => k !== i) }))}>
                                <Trash size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Output */}
            <div className="col">
              <div className="row">
                <h3 className="section-title grow">
                  Output <span className="muted small">{tool.output.length ? 'structured result (structuredContent + outputSchema)' : 'plain text result'}</span>
                </h3>
                <button
                  className="btn sm dashed"
                  onClick={() => setTool((t) => ({ ...t, output: [...t.output, { name: `field${t.output.length + 1}`, type: 'string', required: true, description: '' }] }))}
                >
                  <Plus size={14} /> Add field
                </button>
              </div>
              {tool.output.length === 0 ? (
                <div className="muted small">No fields: your handler returns a String that is sent as text content.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th style={{ width: '22%' }}>Field</th>
                        <th style={{ width: '16%' }}>Type</th>
                        <th style={{ width: '10%' }}>Required</th>
                        <th>Description</th>
                        <th style={{ width: 40 }} aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {tool.output.map((f, i) => (
                        <tr key={i}>
                          <td>
                            <input className="input mono" aria-label="Field name" value={f.name} onChange={(e) => setField(i, { name: e.target.value.replace(/\s/g, '') })} />
                          </td>
                          <td>
                            <select className="select" aria-label="Field type" value={f.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })}>
                              {FIELD_TYPES.map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input type="checkbox" aria-label="Required" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
                          </td>
                          <td>
                            <input className="input" aria-label="Field description" value={f.description} onChange={(e) => setField(i, { description: e.target.value })} />
                          </td>
                          <td>
                            <button className="icon-btn" aria-label="Remove field" onClick={() => setTool((t) => ({ ...t, output: t.output.filter((_, k) => k !== i) }))}>
                              <Trash size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Annotations */}
            <div className="col">
              <h3 className="section-title">Annotations</h3>
              <div className="row wrap">
                {ANNOTATIONS.map((a) => (
                  <button
                    key={a.key}
                    className={`pill-toggle ${tool.annotations[a.key] ? 'on' : ''}`}
                    aria-pressed={tool.annotations[a.key]}
                    title={a.hint}
                    onClick={() => setTool((t) => ({ ...t, annotations: { ...t.annotations, [a.key]: !t.annotations[a.key] } }))}
                  >
                    {tool.annotations[a.key] ? '✓ ' : ''}
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            {issues.length > 0 && (
              <div className={`notice ${issues.some((x) => x.level === 'error') ? 'err' : 'warn'}`}>
                <ul>
                  {issues.map((x, i) => (
                    <li key={i}>{x.text}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      {/* Right: live code */}
      <section className="code-panel" style={{ flex: '3 1 460px', alignSelf: 'stretch', minHeight: 560 }} aria-label="Generated code">
        <div className="code-tabs">
          {tabs.map((t) => (
            <button key={t.key} className={`code-tab ${current?.key === t.key ? 'active' : ''}`} onClick={() => setFileKey(t.key)}>
              {t.file!.path.split('/').pop()}
              {t.file!.owner === 'user' && <span className="tag">yours</span>}
            </button>
          ))}
        </div>
        {current?.file && (
          <div className="code-meta">
            <span className={`owner ${current.file.owner}`}>{current.file.owner === 'user' ? 'YOUR CODE' : 'GENERATED'}</span>
            <span>
              {current.file.owner === 'user'
                ? 'Created once. Studio never overwrites it. Edit it on the Server code page.'
                : 'Rebuilt from the tool definition on every change. Do not edit.'}
            </span>
          </div>
        )}
        {genError && <div className="notice err" style={{ margin: 12 }}>{genError}</div>}
        {current?.file ? <CodeBlock code={current.file.content} language={languageOf(current.file.path)} /> : <div className="empty">Generating...</div>}
      </section>
    </div>
  )
}
