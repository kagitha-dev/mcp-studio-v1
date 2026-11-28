import type { GeneratedFile, Info, Project, SessionInfo, StudioEvent, WorkspaceInfo } from './types'

const TOKEN_KEY = 'mcpstudio.token'

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

export function setToken(t: string) {
  localStorage.setItem(TOKEN_KEY, t)
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers['X-Studio-Token'] = token
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      const j = JSON.parse(text)
      if (j && typeof j.error === 'string') msg = j.error
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, msg)
  }
  return (text ? JSON.parse(text) : null) as T
}

export const api = {
  info: () => call<Info>('GET', '/api/info'),

  projects: () => call<Project[]>('GET', '/api/projects'),
  project: (id: string) => call<Project>('GET', `/api/projects/${id}`),
  createProject: (name: string) => call<Project>('POST', '/api/projects', { name }),
  importProject: (p: unknown) => call<Project>('POST', '/api/projects', p),
  saveProject: (p: Project) => call<Project>('PUT', `/api/projects/${p.id}`, p),
  deleteProject: (id: string) => call<void>('DELETE', `/api/projects/${id}`),

  previewServer: (p: Project) => call<GeneratedFile[]>('POST', '/api/codegen/server', p),
  previewClient: (p: Project) => call<GeneratedFile[]>('POST', '/api/codegen/client', p),
  schemas: (p: Project) => call<Record<string, unknown>>('POST', '/api/codegen/schemas', p),
  downloadUrl: (id: string) => `/api/projects/${id}/download${getToken() ? `?token=${encodeURIComponent(getToken())}` : ''}`,

  workspace: (id: string) => call<WorkspaceInfo>('GET', `/api/projects/${id}/workspace`),
  sync: (id: string) =>
    call<{ dir: string; written: string[]; kept: string[]; removed: string[] }>('POST', `/api/projects/${id}/workspace/sync`),
  build: (id: string) => call<{ started: boolean; channel: string; message?: string }>('POST', `/api/projects/${id}/workspace/build`),
  buildLog: (id: string) => call<StudioEvent[]>('GET', `/api/projects/${id}/workspace/build/log`),
  readFile: (id: string, path: string) =>
    call<{ path: string; exists: boolean; content: string | null }>('GET', `/api/projects/${id}/workspace/file?path=${encodeURIComponent(path)}`),
  writeFile: (id: string, path: string, content: string) =>
    call<{ saved: boolean }>('PUT', `/api/projects/${id}/workspace/file?path=${encodeURIComponent(path)}`, { content }),

  sessions: () => call<SessionInfo[]>('GET', '/api/sessions'),
  session: (id: string) => call<SessionInfo>('GET', `/api/sessions/${id}`),
  startSession: (req: {
    projectId: string
    command: string
    workingDir: string
    debug: boolean
    debugPort: number
    protocolVersion: string
  }) => call<SessionInfo>('POST', '/api/sessions', req),
  stopSession: (id: string) => call<void>('DELETE', `/api/sessions/${id}`),
  sessionEvents: (id: string) => call<StudioEvent[]>('GET', `/api/sessions/${id}/events`),
  request: (id: string, method: string, params?: unknown, timeoutSeconds?: number) =>
    call<any>('POST', `/api/sessions/${id}/request`, { method, params: params ?? {}, timeoutSeconds }),
  raw: (id: string, json: string, timeoutSeconds?: number) =>
    call<any>('POST', `/api/sessions/${id}/raw`, { json, timeoutSeconds }),
}
