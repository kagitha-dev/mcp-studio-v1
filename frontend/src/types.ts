export type ParamType = 'string' | 'integer' | 'number' | 'boolean' | 'enum' | 'array' | 'object'
export type FieldType = Exclude<ParamType, 'enum'>

export const PARAM_TYPES: ParamType[] = ['string', 'integer', 'number', 'boolean', 'enum', 'array', 'object']
export const FIELD_TYPES: FieldType[] = ['string', 'integer', 'number', 'boolean', 'array', 'object']

export interface ParamDef {
  name: string
  type: ParamType
  required: boolean
  description: string
  enumValues: string[]
}

export interface FieldDef {
  name: string
  type: FieldType
  required: boolean
  description: string
}

export interface ToolAnnotations {
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

export interface ToolDef {
  name: string
  title: string
  description: string
  params: ParamDef[]
  output: FieldDef[]
  annotations: ToolAnnotations
}

export interface ServerInfo {
  name: string
  version: string
  basePackage: string
  description: string
  sdkVersion: string
  javaVersion: string
}

export interface RunConfig {
  command: string
  workingDir: string
  debug: boolean
  debugPort: number
  protocolVersion: string
}

export interface Project {
  id: string
  server: ServerInfo
  tools: ToolDef[]
  run: RunConfig
  updatedAt?: string
}

export interface GeneratedFile {
  path: string
  content: string
  owner: 'generated' | 'user'
  language: 'java' | 'xml' | 'json' | 'markdown'
  group: 'server' | 'client'
}

export interface WorkspaceInfo {
  dir: string
  exists: boolean
  jar: string
  jarExists: boolean
  jarModified: number | null
  building: boolean
  mavenCommand: string
  runCommand: string
}

export interface SessionInfo {
  id: string
  projectId: string
  channel: string
  command: string
  workingDir: string | null
  protocolVersion: string
  debug: boolean
  debugPort: number
  alive: boolean
  pid: number | null
  exitCode: number | null
  startedAt: number
}

export interface StudioEvent {
  seq: number
  ts: number
  channel: string
  kind: 'rpc' | 'stderr' | 'stdout' | 'status' | 'log'
  direction?: 'in' | 'out'
  rpcType?: 'request' | 'response' | 'error' | 'notification' | 'unknown'
  method?: string
  toolName?: string
  id?: string
  json?: string
  bytes?: number
  latencyMs?: number
  errorMessage?: string
  toolError?: boolean
  text?: string
  warning?: string
  state?: string
  [key: string]: unknown
}

export interface Info {
  studioVersion: string
  protocolVersion: string
  dataDir: string
  mavenCommand: string
  javaVersion: string
  os: string
  tokenRequired: boolean
}

export function newTool(name = 'newTool'): ToolDef {
  return {
    name,
    title: '',
    description: '',
    params: [{ name: 'input', type: 'string', required: true, description: '', enumValues: [] }],
    output: [{ name: 'result', type: 'string', required: true, description: '' }],
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }
}
