import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, setToken } from './api'
import { useChannel, useSocketUp } from './events'
import type { Info, Project, StudioEvent } from './types'
import { Logo, Play } from './components/Icons'
import Designer from './pages/Designer'
import CodePage from './pages/CodePage'
import Inspector from './pages/Inspector'
import ClientPage from './pages/ClientPage'

export type Route = 'designer' | 'code' | 'inspector' | 'client'

export interface BuildState {
  state: 'idle' | 'running' | 'success' | 'failed'
  lines: string[]
  jar?: string
  durationMs?: number
}

export interface StudioContext {
  project: Project
  update: (fn: (p: Project) => Project) => void
  flush: () => Promise<Project>
  info: Info | null
  build: BuildState
  startBuild: (thenRun?: boolean) => Promise<void>
  autostart: boolean
  clearAutostart: () => void
  go: (r: Route) => void
}

const ROUTES: { id: Route; label: string; group: string }[] = [
  { id: 'designer', label: 'Tool designer', group: 'Design' },
  { id: 'code', label: 'Server code', group: 'Generate' },
  { id: 'client', label: 'Typed client', group: 'Generate' },
  { id: 'inspector', label: 'Inspector', group: 'Run' },
]

function readRoute(): Route {
  const h = location.hash.replace(/^#\/?/, '')
  return (ROUTES.find((r) => r.id === h)?.id ?? 'designer') as Route
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute())
  const [info, setInfo] = useState<Info | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState<Project | null>(null)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved')
  const [error, setError] = useState<string | null>(null)
  const [needToken, setNeedToken] = useState(false)
  const [build, setBuild] = useState<BuildState>({ state: 'idle', lines: [] })
  const [autostart, setAutostart] = useState(false)
  const runAfterBuild = useRef(false)
  const saveTimer = useRef<number | undefined>(undefined)
  const latest = useRef<Project | null>(null)
  const socketUp = useSocketUp()

  useEffect(() => {
    const on = () => setRoute(readRoute())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const go = useCallback((r: Route) => {
    location.hash = `#/${r}`
  }, [])

  const load = useCallback(async () => {
    try {
      setInfo(await api.info())
      const list = await api.projects()
      setProjects(list)
      const wanted = localStorage.getItem('mcpstudio.project')
      const pick = list.find((p) => p.id === wanted) ?? list[0]
      if (pick) {
        setProject(pick)
        latest.current = pick
      }
      setNeedToken(false)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setNeedToken(true)
      else setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const save = useCallback(async (): Promise<Project> => {
    const p = latest.current
    if (!p) throw new Error('No project')
    window.clearTimeout(saveTimer.current)
    setSaveState('saving')
    try {
      const saved = await api.saveProject(p)
      setSaveState(latest.current === p ? 'saved' : 'dirty')
      setProjects((ps) => ps.map((x) => (x.id === saved.id ? saved : x)))
      return saved
    } catch (e) {
      setSaveState('error')
      setError((e as Error).message)
      throw e
    }
  }, [])

  const update = useCallback(
    (fn: (p: Project) => Project) => {
      setProject((cur) => {
        if (!cur) return cur
        const next = fn(cur)
        latest.current = next
        return next
      })
      setSaveState('dirty')
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => {
        save().catch(() => undefined)
      }, 700)
    },
    [save],
  )

  const selectProject = async (id: string) => {
    if (saveState === 'dirty') await save().catch(() => undefined)
    const p = await api.project(id)
    localStorage.setItem('mcpstudio.project', id)
    setProject(p)
    latest.current = p
    setBuild({ state: 'idle', lines: [] })
  }

  const createProject = async () => {
    const name = prompt('Server name', 'my-mcp-server')
    if (!name) return
    const p = await api.createProject(name)
    setProjects((ps) => [p, ...ps])
    await selectProject(p.id)
    go('designer')
  }

  const deleteProject = async () => {
    if (!project) return
    if (!confirm(`Delete project "${project.server.name}"? Its workspace folder stays on disk.`)) return
    await api.deleteProject(project.id)
    localStorage.removeItem('mcpstudio.project')
    setProject(null)
    load()
  }

  useChannel(project ? `build:${project.id}` : null, (e: StudioEvent) => {
    if (e.kind === 'log') {
      setBuild((b) => ({ ...b, lines: [...b.lines, e.text ?? ''].slice(-4000) }))
    } else if (e.kind === 'status') {
      if (e.state === 'running') setBuild({ state: 'running', lines: [`$ ${String(e.command ?? 'mvn package')}`] })
      else if (e.state === 'success' || e.state === 'failed') {
        setBuild((b) => ({ ...b, state: e.state as 'success' | 'failed', jar: String(e.jar ?? ''), durationMs: Number(e.durationMs ?? 0) }))
        if (e.state === 'success' && runAfterBuild.current) {
          runAfterBuild.current = false
          setAutostart(true)
          go('inspector')
        }
        runAfterBuild.current = false
      }
    }
  })

  const startBuild = useCallback(
    async (thenRun = false) => {
      if (!latest.current) return
      await save()
      runAfterBuild.current = thenRun
      setBuild({ state: 'running', lines: ['Generating sources and starting Maven...'] })
      const r = await api.build(latest.current.id)
      if (!r.started) setError(r.message ?? 'A build is already running')
    },
    [save],
  )

  if (needToken) return <TokenGate onDone={load} />

  const ctx: StudioContext | null = project
    ? {
        project,
        update,
        flush: save,
        info,
        build,
        startBuild,
        autostart,
        clearAutostart: () => setAutostart(false),
        go,
      }
    : null

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/designer" className="brand" style={{ color: '#f2f4f7', textDecoration: 'none' }}>
          <Logo /> MCP Studio
        </a>
        <span className="sep">/</span>
        <select
          aria-label="Project"
          value={project?.id ?? ''}
          onChange={(e) => (e.target.value === '__new' ? createProject() : selectProject(e.target.value))}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.server.name}
            </option>
          ))}
          <option value="__new">+ New project</option>
        </select>
        {project && (
          <span className="small" style={{ color: '#aeb5c0' }}>
            v{project.server.version} · Java {project.server.javaVersion} · SDK {project.server.sdkVersion}
          </span>
        )}
        <span className="chip spec">spec {info?.protocolVersion ?? '2026-07-28'}</span>
        <span className="small" style={{ color: saveState === 'error' ? '#ffb4b4' : '#aeb5c0' }}>
          {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Unsaved changes' : saveState === 'error' ? 'Save failed' : 'All changes saved'}
        </span>
        <div className="spacer" />
        {!socketUp && <span className="chip warn">Live updates reconnecting</span>}
        {project && (
          <a className="btn ghost-dark" href={api.downloadUrl(project.id)} onClick={() => save().catch(() => undefined)}>
            Download .zip
          </a>
        )}
        {project && (
          <button className="btn primary" disabled={build.state === 'running'} onClick={() => startBuild(true).catch((e) => setError(e.message))}>
            <Play size={14} /> {build.state === 'running' ? 'Building...' : 'Build & Run'}
          </button>
        )}
      </header>

      {error && (
        <div className="notice err" style={{ margin: '12px 20px 0' }} role="alert">
          <div className="row">
            <span className="grow">{error}</span>
            <button className="btn sm" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="body">
        <nav className="nav" aria-label="Studio sections">
          {['Design', 'Generate', 'Run'].map((g) => (
            <div key={g} style={{ display: 'contents' }}>
              <span className="nav-label">{g}</span>
              {ROUTES.filter((r) => r.group === g).map((r) => (
                <a key={r.id} href={`#/${r.id}`} className={route === r.id ? 'active' : ''}>
                  {r.label}
                </a>
              ))}
            </div>
          ))}
          <div className="spacer" />
          {project && (
            <button className="btn sm danger" style={{ margin: '12px 6px 0' }} onClick={deleteProject}>
              Delete project
            </button>
          )}
          {info && (
            <div className="small muted" style={{ padding: '10px 10px 0' }}>
              Data: <span className="mono">{info.dataDir}</span>
            </div>
          )}
        </nav>

        <main className="main">
          {!ctx ? (
            <div className="panel panel-pad empty">
              {projects.length === 0 ? (
                <button className="btn primary" onClick={createProject}>
                  Create your first MCP server
                </button>
              ) : (
                'Loading...'
              )}
            </div>
          ) : route === 'designer' ? (
            <Designer key={ctx.project.id} ctx={ctx} />
          ) : route === 'code' ? (
            <CodePage key={ctx.project.id} ctx={ctx} />
          ) : route === 'client' ? (
            <ClientPage key={ctx.project.id} ctx={ctx} />
          ) : (
            <Inspector key={ctx.project.id} ctx={ctx} />
          )}
        </main>
      </div>
    </div>
  )
}

function TokenGate({ onDone }: { onDone: () => void }) {
  const [t, setT] = useState('')
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100%' }}>
      <form
        className="panel panel-pad col"
        style={{ width: 360 }}
        onSubmit={(e) => {
          e.preventDefault()
          setToken(t)
          onDone()
        }}
      >
        <div className="brand" style={{ color: 'var(--ink)' }}>
          <Logo /> MCP Studio
        </div>
        <p className="muted small">This Studio is protected. Enter the access token set in mcpstudio.access-token.</p>
        <label className="field">
          Access token
          <input className="input mono" type="password" value={t} onChange={(e) => setT(e.target.value)} autoFocus />
        </label>
        <button className="btn primary" type="submit">
          Continue
        </button>
      </form>
    </div>
  )
}
