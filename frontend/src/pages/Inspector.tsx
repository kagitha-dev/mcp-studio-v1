import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { StudioContext } from '../App'
import { api } from '../api'
import { CodeBlock, prettyJson } from '../components/Code'
import { Bug, Copy, Play, Stop } from '../components/Icons'
import { useChannel } from '../events'
import type { SessionInfo, StudioEvent, WorkspaceInfo } from '../types'

interface McpTool {
  name: string
  title?: string
  description?: string
  inputSchema?: { type?: string; properties?: Record<string, JsonSchema>; required?: string[] }
  outputSchema?: unknown
}
interface JsonSchema {
  type?: string | string[]
  description?: string
  enum?: unknown[]
  default?: unknown
}

type Filter = 'all' | 'requests' | 'responses' | 'errors' | 'notifications'

const sessionKey = (projectId: string) => `mcpstudio.session.${projectId}`

function time(ts: number) {
  const d = new Date(ts)
  return d.toLocaleTimeString([], { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0')
}

function typeOf(s: JsonSchema): string {
  if (s.enum) return 'enum'
  const t = Array.isArray(s.type) ? s.type.find((x) => x !== 'null') : s.type
  return t ?? 'string'
}

export default function Inspector({ ctx }: { ctx: StudioContext }) {
  const { project, update, autostart, clearAutostart, build, startBuild } = ctx
  const [ws, setWs] = useState<WorkspaceInfo | null>(null)
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [events, setEvents] = useState<StudioEvent[]>([])
  const [command, setCommand] = useState(project.run.command)
  const [workingDir, setWorkingDir] = useState(project.run.workingDir)
  const [debug, setDebug] = useState(project.run.debug)
  const [debugPort, setDebugPort] = useState(project.run.debugPort || 5005)
  const [protocolVersion, setProtocolVersion] = useState(project.run.protocolVersion || '2026-07-28')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [tools, setTools] = useState<McpTool[] | null>(null)
  const [toolName, setToolName] = useState('')
  const [args, setArgs] = useState<Record<string, string | boolean>>({})
  const [result, setResult] = useState<{ data: any; ms: number } | null>(null)
  const [calling, setCalling] = useState(false)
  const [contract, setContract] = useState<{ ok: boolean; notes: string[] } | null>(null)

  const [selected, setSelected] = useState<number | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [raw, setRaw] = useState('')
  const [customMethod, setCustomMethod] = useState('server/discover')
  const [customParams, setCustomParams] = useState('{}')
  const [logFrom, setLogFrom] = useState(0)
  const [msgFrom, setMsgFrom] = useState(0)
  const started = useRef(false)

  const alive = !!session?.alive

  // workspace info (jar path for the default command)
  useEffect(() => {
    api.workspace(project.id).then((w) => {
      setWs(w)
      setCommand((c) => c || (w.jarExists ? w.runCommand : ''))
    })
  }, [project.id, build.state])

  // restore the session of this project after a reload
  useEffect(() => {
    const id = localStorage.getItem(sessionKey(project.id))
    setSession(null)
    setEvents([])
    setTools(null)
    if (!id) return
    api
      .session(id)
      .then(async (s) => {
        setSession(s)
        const ev = await api.sessionEvents(id)
        setEvents(ev)
        // rebuild the tool list from the last tools/list response
        for (let i = ev.length - 1; i >= 0; i--) {
          const e = ev[i]
          if (e.kind === 'rpc' && e.direction === 'in' && e.method === 'tools/list' && e.json) {
            try {
              setTools(JSON.parse(e.json).result?.tools ?? null)
            } catch {
              /* ignore */
            }
            break
          }
        }
      })
      .catch(() => localStorage.removeItem(sessionKey(project.id)))
  }, [project.id])

  useChannel(session ? `session:${session.id}` : null, (e) => {
    setEvents((list) => (list.some((x) => x.seq === e.seq) ? list : [...list, e].slice(-5000)))
    if (e.kind === 'status') {
      if (e.state === 'exited') setSession((s) => (s ? { ...s, alive: false, exitCode: Number(e.exitCode) } : s))
      if (e.state === 'running') setSession((s) => (s ? { ...s, alive: true, pid: Number(e.pid) } : s))
    }
  })

  const listTools = useCallback(
    async (id?: string) => {
      const sid = id ?? session?.id
      if (!sid) return
      try {
        const r = await api.request(sid, 'tools/list', {}, 60)
        if (r?.error) {
          setError(`tools/list failed: ${r.error.message}`)
          return
        }
        const list: McpTool[] = r?.result?.tools ?? []
        setTools(list)
        setToolName((cur) => (list.some((t) => t.name === cur) ? cur : list[0]?.name ?? ''))
      } catch (e) {
        setError((e as Error).message)
      }
    },
    [session?.id],
  )

  const start = useCallback(
    async (cmdOverride?: string) => {
      setBusy(true)
      setError(null)
      setResult(null)
      try {
        if (session?.alive) await api.stopSession(session.id).catch(() => undefined)
        const cmd = (cmdOverride ?? command).trim()
        const s = await api.startSession({ projectId: project.id, command: cmd, workingDir, debug, debugPort, protocolVersion })
        localStorage.setItem(sessionKey(project.id), s.id)
        setSession(s)
        setEvents(await api.sessionEvents(s.id))
        setTools(null)
        setSelected(null)
        setLogFrom(0)
        setMsgFrom(0)
        update((p) => ({ ...p, run: { command: cmd, workingDir, debug, debugPort, protocolVersion } }))
        await listTools(s.id)
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setBusy(false)
      }
    },
    [session, command, workingDir, debug, debugPort, protocolVersion, project.id, update, listTools],
  )

  const stop = async () => {
    if (!session) return
    await api.stopSession(session.id).catch(() => undefined)
    setSession({ ...session, alive: false })
  }

  // "Build & Run" from the top bar lands here
  useEffect(() => {
    if (!autostart || !ws || started.current) return
    if (!ws.jarExists) return
    started.current = true
    clearAutostart()
    setCommand(ws.runCommand)
    start(ws.runCommand).finally(() => {
      started.current = false
    })
  }, [autostart, ws, clearAutostart, start])

  // contract check: running server vs. your design
  useEffect(() => {
    if (!tools) {
      setContract(null)
      return
    }
    api.schemas(project).then((designed) => {
      const notes: string[] = []
      const serverNames = new Set(tools.map((t) => t.name))
      for (const name of Object.keys(designed)) if (!serverNames.has(name)) notes.push(`"${name}" is designed but the running server does not have it. Rebuild?`)
      for (const t of tools) {
        const d = designed[t.name] as { properties?: Record<string, JsonSchema>; required?: string[] } | undefined
        if (!d) {
          notes.push(`"${t.name}" is served but not in your design.`)
          continue
        }
        const sp = t.inputSchema?.properties ?? {}
        const dp = d.properties ?? {}
        for (const k of Object.keys(dp)) {
          if (!sp[k]) notes.push(`${t.name}: parameter "${k}" is missing on the server.`)
          else if (typeOf(sp[k]) !== typeOf(dp[k])) notes.push(`${t.name}: "${k}" is ${typeOf(sp[k])} on the server but ${typeOf(dp[k])} in your design.`)
        }
        for (const k of Object.keys(sp)) if (!dp[k]) notes.push(`${t.name}: server has an extra parameter "${k}".`)
        const sr = [...(t.inputSchema?.required ?? [])].sort().join(',')
        const dr = [...(d.required ?? [])].sort().join(',')
        if (sr !== dr) notes.push(`${t.name}: required parameters differ (server: ${sr || 'none'}, design: ${dr || 'none'}).`)
      }
      setContract({ ok: notes.length === 0, notes })
    })
  }, [tools, project])

  const tool = tools?.find((t) => t.name === toolName)
  const props = tool?.inputSchema?.properties ?? {}
  const required = new Set(tool?.inputSchema?.required ?? [])

  const callTool = async () => {
    if (!session || !tool) return
    const out: Record<string, unknown> = {}
    try {
      for (const [k, s] of Object.entries(props)) {
        const v = args[k]
        const t = typeOf(s)
        if (t === 'boolean') {
          if (v !== undefined) out[k] = v === true
          continue
        }
        if (v === undefined || v === '') {
          continue
        }
        const str = String(v)
        if (t === 'integer') out[k] = parseInt(str, 10)
        else if (t === 'number') out[k] = parseFloat(str)
        else if (t === 'array' || t === 'object') out[k] = JSON.parse(str)
        else out[k] = str
      }
    } catch {
      setError('Array and object parameters must be valid JSON.')
      return
    }
    setCalling(true)
    setError(null)
    const t0 = performance.now()
    try {
      const r = await api.request(session.id, 'tools/call', { name: tool.name, arguments: out }, 600)
      setResult({ data: r, ms: Math.round(performance.now() - t0) })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCalling(false)
    }
  }

  const sendCustom = async () => {
    if (!session) return
    try {
      const params = customParams.trim() ? JSON.parse(customParams) : {}
      await api.request(session.id, customMethod.trim(), params, 60)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const sendRaw = async () => {
    if (!session) return
    try {
      await api.raw(session.id, raw, 60)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // message list
  const rpc = useMemo(() => events.filter((e) => e.kind === 'rpc' && e.seq > msgFrom), [events, msgFrom])
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rpc.filter((e) => {
      if (filter === 'requests' && e.rpcType !== 'request') return false
      if (filter === 'responses' && e.rpcType !== 'response' && e.rpcType !== 'error') return false
      if (filter === 'errors' && e.rpcType !== 'error' && !e.toolError) return false
      if (filter === 'notifications' && e.rpcType !== 'notification') return false
      if (q && !(e.json ?? '').toLowerCase().includes(q) && !(e.method ?? '').toLowerCase().includes(q)) return false
      return true
    })
  }, [rpc, filter, search])
  const errorsCount = rpc.filter((e) => e.rpcType === 'error' || e.toolError).length
  const sel = rpc.find((e) => e.seq === selected) ?? null
  const pair = sel?.id ? rpc.find((e) => e.id === sel.id && e.seq !== sel.seq && e.direction !== sel.direction) : undefined
  const logs = events.filter((e) => (e.kind === 'stderr' || e.kind === 'stdout' || e.kind === 'status') && e.seq > logFrom)

  const listRef = useRef<HTMLDivElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    listRef.current?.scrollTo(0, listRef.current.scrollHeight)
  }, [shown.length])
  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight)
  }, [logs.length])

  const label = (e: StudioEvent) => {
    const m = e.method ?? (e.rpcType === 'response' ? 'response' : '?')
    const tn = e.toolName ? ` · ${e.toolName}` : ''
    if (e.direction === 'in' && (e.rpcType === 'response' || e.rpcType === 'error')) return `${e.rpcType === 'error' ? 'error' : 'result'} · ${m}${tn}`
    return m + tn
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      {/* Launch */}
      <section className="panel panel-pad col" style={{ gap: 12 }}>
        <div className="row wrap">
          <h2 className="grow" style={{ fontSize: 16 }}>
            Inspector
          </h2>
          {session && (
            <span className={`chip ${alive ? 'ok' : 'neutral'}`}>
              <span className="dot" style={{ background: alive ? '#2fae6b' : '#9aa3b0' }} />
              {alive ? `Running · pid ${session.pid}` : `Stopped${session.exitCode != null ? ` · exit ${session.exitCode}` : ''}`}
            </span>
          )}
          {session?.debug && alive && (
            <span className="chip warn">
              <Bug size={12} /> JDWP on :{session.debugPort}
            </span>
          )}
        </div>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: '4 1 360px' }}>
            Command <span className="hint">how to start your server over stdio</span>
            <input className="input mono" value={command} placeholder="java -jar target/my-server.jar" onChange={(e) => setCommand(e.target.value)} />
          </label>
          <label className="field" style={{ flex: '2 1 200px' }}>
            Working directory <span className="hint">optional</span>
            <input className="input mono" value={workingDir} placeholder={ws?.dir ?? ''} onChange={(e) => setWorkingDir(e.target.value)} />
          </label>
          <label className="field" style={{ flex: '0 1 130px' }}>
            Protocol
            <input className="input mono" value={protocolVersion} onChange={(e) => setProtocolVersion(e.target.value)} />
          </label>
        </div>
        <div className="row wrap">
          <label className="check">
            <input type="checkbox" checked={debug} onChange={(e) => setDebug(e.target.checked)} /> Debug mode (JDWP)
          </label>
          <label className="check">
            port
            <input className="input mono" style={{ width: 90, minHeight: 30 }} type="number" value={debugPort} onChange={(e) => setDebugPort(Number(e.target.value))} />
          </label>
          <div className="spacer" />
          {ws?.jarExists && command !== ws.runCommand && (
            <button className="btn sm" onClick={() => setCommand(ws.runCommand)}>
              Use built jar
            </button>
          )}
          {!ws?.jarExists && (
            <button className="btn sm" disabled={build.state === 'running'} onClick={() => startBuild(true)}>
              {build.state === 'running' ? 'Building...' : 'Build the project first'}
            </button>
          )}
          {alive && (
            <button className="btn danger" onClick={stop}>
              <Stop size={12} /> Stop
            </button>
          )}
          <button className="btn primary" disabled={busy || !command.trim()} onClick={() => start()}>
            <Play size={12} /> {alive ? 'Restart' : 'Start'}
          </button>
        </div>
        {debug && (
          <div className="notice info small">
            The server starts with a JDWP agent on port {debugPort}. In IntelliJ use Run, Edit Configurations, Remote JVM Debug, host localhost, port {debugPort}. Set a breakpoint in
            your HandlerImpl, attach, then call the tool below.
          </div>
        )}
        {error && (
          <div className="notice err row">
            <span className="grow">{error}</span>
            <button className="btn sm" onClick={() => setError(null)}>
              Close
            </button>
          </div>
        )}
      </section>

      <div className="grid-cols" style={{ alignItems: 'stretch' }}>
        {/* Tools */}
        <aside className="col" style={{ flex: '1 1 300px', minWidth: 0, gap: 16 }}>
          <section className="panel panel-pad col" style={{ gap: 12 }}>
            <div className="row">
              <h2 className="grow" style={{ fontSize: 14 }}>
                Tools
              </h2>
              <button className="btn sm" disabled={!alive} onClick={() => listTools()}>
                List tools
              </button>
            </div>
            {!session && <div className="muted small">Start the server to list its tools.</div>}
            {tools && tools.length === 0 && <div className="muted small">The server returned no tools.</div>}
            {tools?.map((t) => (
              <button
                key={t.name}
                className={`list-item ${t.name === toolName ? 'active' : ''}`}
                onClick={() => {
                  setToolName(t.name)
                  setArgs({})
                  setResult(null)
                }}
              >
                <span className="mono" style={{ fontWeight: 500 }}>
                  {t.name}
                </span>
                {t.description && <span className="small muted">{t.description}</span>}
              </button>
            ))}

            {tool && (
              <form
                className="col"
                style={{ gap: 10, borderTop: '1px solid var(--line)', paddingTop: 12 }}
                onSubmit={(e) => {
                  e.preventDefault()
                  callTool()
                }}
              >
                {Object.keys(props).length === 0 && <div className="muted small">This tool takes no arguments.</div>}
                {Object.entries(props).map(([k, s]) => {
                  const t = typeOf(s)
                  const v = args[k]
                  const set = (val: string | boolean) => setArgs((a) => ({ ...a, [k]: val }))
                  return (
                    <label key={k} className="field">
                      <span>
                        <span className="mono">{k}</span>{' '}
                        <span className="hint">
                          {t}
                          {required.has(k) ? ' · required' : ''}
                          {s.description ? ` · ${s.description}` : ''}
                        </span>
                      </span>
                      {t === 'boolean' ? (
                        <input type="checkbox" checked={v === true} onChange={(e) => set(e.target.checked)} style={{ width: 18, height: 18 }} />
                      ) : t === 'enum' ? (
                        <select className="select" value={String(v ?? '')} onChange={(e) => set(e.target.value)}>
                          <option value="">{required.has(k) ? 'Choose...' : '(not set)'}</option>
                          {(s.enum ?? []).map((o) => (
                            <option key={String(o)}>{String(o)}</option>
                          ))}
                        </select>
                      ) : t === 'array' || t === 'object' ? (
                        <textarea className="textarea mono" rows={3} placeholder={t === 'array' ? '["a", "b"]' : '{"key": "value"}'} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
                      ) : (
                        <input className="input" type={t === 'integer' || t === 'number' ? 'number' : 'text'} step={t === 'number' ? 'any' : undefined} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
                      )}
                    </label>
                  )
                })}
                <button className="btn primary" type="submit" disabled={!alive || calling}>
                  {calling ? 'Calling...' : `Call ${tool.name}`}
                </button>
              </form>
            )}

            {result && (
              <div className="col" style={{ gap: 8 }}>
                <div className="row">
                  <span className="section-title grow">Result</span>
                  {result.data?.error ? (
                    <span className="chip err">JSON-RPC error</span>
                  ) : result.data?.result?.isError ? (
                    <span className="chip err">isError</span>
                  ) : (
                    <span className="chip ok">OK</span>
                  )}
                  <span className="small muted">{result.ms} ms</span>
                </div>
                {result.data?.error && <div className="notice err small">{result.data.error.message}</div>}
                {(result.data?.result?.content ?? []).map((c: any, i: number) =>
                  c.type === 'text' ? (
                    <div key={i} className="notice info" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {c.text}
                    </div>
                  ) : (
                    <CodeBlock key={i} code={JSON.stringify(c, null, 2)} language="json" style={{ background: 'var(--code-bg)', borderRadius: 8, maxHeight: 200 }} />
                  ),
                )}
                {result.data?.result?.structuredContent && (
                  <>
                    <span className="small muted">structuredContent</span>
                    <CodeBlock
                      code={JSON.stringify(result.data.result.structuredContent, null, 2)}
                      language="json"
                      style={{ background: 'var(--code-bg)', borderRadius: 8, maxHeight: 220 }}
                    />
                  </>
                )}
              </div>
            )}

            {contract && (
              <div className={`notice ${contract.ok ? 'ok' : 'warn'} small`}>
                {contract.ok ? (
                  `Contract check: the running server matches your design (${tools?.length ?? 0} tools).`
                ) : (
                  <>
                    Contract check found differences:
                    <ul>
                      {contract.notes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="panel panel-pad col" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 14 }}>Custom request</h2>
            <span className="small muted">Protocol version, client info and capabilities are added to params._meta for you.</span>
            <label className="field">
              Method
              <input className="input mono" list="mcp-methods" value={customMethod} onChange={(e) => setCustomMethod(e.target.value)} />
              <datalist id="mcp-methods">
                {['server/discover', 'tools/list', 'tools/call', 'resources/list', 'resources/read', 'prompts/list', 'prompts/get'].map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>
            <label className="field">
              Params (JSON)
              <textarea className="textarea mono" rows={3} value={customParams} onChange={(e) => setCustomParams(e.target.value)} />
            </label>
            <button className="btn" disabled={!alive} onClick={sendCustom}>
              Send request
            </button>
          </section>
        </aside>

        {/* Messages */}
        <section className="panel" style={{ flex: '2 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} aria-label="JSON-RPC messages">
          <div className="panel-head">
            <h2 className="grow">JSON-RPC 2.0 messages</h2>
            <button className="btn sm" onClick={() => setMsgFrom(events.length ? events[events.length - 1].seq : 0)}>
              Clear
            </button>
          </div>
          <div className="row wrap" style={{ padding: '8px 12px', borderBottom: '1px solid var(--line)' }}>
            {(
              [
                ['all', `All ${rpc.length}`],
                ['requests', 'Requests'],
                ['responses', 'Responses'],
                ['notifications', 'Notifications'],
                ['errors', `Errors ${errorsCount}`],
              ] as [Filter, string][]
            ).map(([f, l]) => (
              <button key={f} className={`pill-toggle ${filter === f ? 'on' : ''}`} style={{ fontFamily: 'inherit' }} onClick={() => setFilter(f)}>
                {l}
              </button>
            ))}
            <input className="input" style={{ flex: '1 1 140px', minHeight: 32 }} placeholder="Search messages" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="msg-row" style={{ background: '#f7f8fa', cursor: 'default', minHeight: 30, fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase' }}>
            <span>Dir</span>
            <span>Method</span>
            <span>id</span>
            <span style={{ textAlign: 'right' }}>Time</span>
          </div>
          <div ref={listRef} style={{ overflowY: 'auto', flex: '1 1 auto', maxHeight: 560 }}>
            {shown.length === 0 && <div className="empty">No messages yet.</div>}
            {shown.map((e) => {
              const bad = e.rpcType === 'error' || e.toolError
              return (
                <button key={e.seq} className={`msg-row ${selected === e.seq ? 'active' : ''}`} onClick={() => setSelected(e.seq)}>
                  <span className={`dir ${bad ? 'err' : e.direction}`}>{e.direction === 'out' ? 'C → S' : 'S → C'}</span>
                  <span className="mono" style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {label(e)}
                  </span>
                  <span className="mono small muted">{e.id ?? ''}</span>
                  <span className="small muted" style={{ textAlign: 'right' }}>
                    {e.latencyMs != null ? `${e.latencyMs} ms` : time(e.ts).slice(3, 9)}
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Detail */}
        <section className="code-panel" style={{ flex: '3 1 420px', minHeight: 520 }} aria-label="Selected message">
          {sel ? (
            <>
              <div className="code-meta" style={{ paddingTop: 12, color: '#e3e7ee' }}>
                <span className={`dir ${sel.rpcType === 'error' || sel.toolError ? 'err' : sel.direction}`}>{sel.direction === 'out' ? 'C → S' : 'S → C'}</span>
                <span className="mono">{label(sel)}</span>
                <span style={{ color: 'var(--code-muted)' }}>
                  id {sel.id ?? '-'} · {sel.bytes} bytes · {time(sel.ts)}
                  {sel.latencyMs != null ? ` · ${sel.latencyMs} ms` : ''}
                </span>
                <div className="spacer" />
                {pair && (
                  <button className="btn sm ghost-dark" onClick={() => setSelected(pair.seq)}>
                    {pair.direction === 'in' ? 'Go to response' : 'Go to request'}
                  </button>
                )}
                <button className="btn sm ghost-dark" onClick={() => navigator.clipboard.writeText(prettyJson(sel.json))}>
                  <Copy size={12} /> Copy
                </button>
                {sel.direction === 'out' && (
                  <button className="btn sm ghost-dark" onClick={() => setRaw(prettyJson(sel.json))}>
                    Edit &amp; resend
                  </button>
                )}
              </div>
              <CodeBlock code={prettyJson(sel.json)} language="json" />
            </>
          ) : (
            <div className="empty" style={{ color: 'var(--code-muted)' }}>
              Select a message to see the exact JSON that went over stdio.
              <br />
              In spec 2026-07-28 there is no initialize handshake: every request carries its protocol version and client info in params._meta.
            </div>
          )}
          <div style={{ borderTop: '1px solid var(--code-line)', padding: 12 }} className="col">
            <span className="small" style={{ color: 'var(--code-muted)' }}>
              Raw message: sent exactly as typed, nothing added
            </span>
            <textarea
              className="code-editor"
              style={{ minHeight: 110, border: '1px solid var(--code-line)', borderRadius: 8 }}
              spellCheck={false}
              placeholder='{"jsonrpc": "2.0", "id": 100, "method": "tools/list", "params": {}}'
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
            <div className="row">
              <div className="spacer" />
              <button className="btn sm primary" disabled={!alive || !raw.trim()} onClick={sendRaw}>
                Send raw
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Server log */}
      <section className="panel" aria-label="Server log">
        <div className="panel-head">
          <h2 className="grow">Server log (stderr)</h2>
          <span className="small muted">{logs.length} lines</span>
          <button className="btn sm" onClick={() => setLogFrom(events.length ? events[events.length - 1].seq : 0)}>
            Clear
          </button>
        </div>
        <div className="log" ref={logRef} style={{ maxHeight: 240 }}>
          {logs.length === 0 && <div className="muted">Output your server writes to stderr shows up here.</div>}
          {logs.map((e) => (
            <div key={e.seq} className={`line ${e.kind === 'stdout' ? 'warn' : e.kind === 'status' ? 'status' : ''}`}>
              <span className="ts">{time(e.ts)}</span>
              <span className="txt">
                {e.kind === 'status'
                  ? `[${e.state}]${e.command ? ' ' + e.command : ''}${e.pid ? ' pid ' + e.pid : ''}${e.exitCode != null ? ' exit code ' + e.exitCode : ''}`
                  : e.kind === 'stdout'
                    ? `stdout: ${e.text}  (${e.warning})`
                    : e.text}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
