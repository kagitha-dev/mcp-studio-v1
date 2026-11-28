# MCP Studio

Design, generate, build, run and inspect **MCP servers in Java**. MCP Studio targets the modern
[MCP Java SDK](https://java.sdk.modelcontextprotocol.io/latest/) (`io.modelcontextprotocol.modern`) and
protocol version **2026-07-28**, the stateless spec without the `initialize` handshake.

It is a single Spring Boot + React application: one jar serves the UI and the API.

## What it does

| Page | What you get |
|---|---|
| **Tool designer** | Server info and tools: name, description, typed parameters (string, integer, number, boolean, enum, array, object), structured output fields and annotations. Includes a linter and a live code preview. |
| **Server code** | A complete Maven project. Generated files are rebuilt on every change. Your `*HandlerImpl.java` files are created once, never overwritten, and editable in the browser. You can write the project to the workspace, build it, or download it as a zip. |
| **Typed client** | A Java client with one method per tool (`client.sayHello("Prasad")`) on top of the SDK's `McpSyncClient`. |
| **Inspector** | Starts your server over stdio, lists tools and builds a form for each one from its `inputSchema`. It shows every JSON-RPC 2.0 message in both directions (with request/response pairing and latency), plus server stderr. It also has a contract check (running server vs. design), custom and raw requests, and a debug mode (JDWP) for attaching your IDE. |

### Generated project layout

```
pom.xml                          generated (SDK BOM, shaded runnable jar)
src/main/java/<pkg>/
  <Name>Application.java         generated: McpServer + StdioMcpTransport
  ToolRegistry.java              generated: Map<String, McpSyncTool>, list() and find()
  tools/
    Args.java                    generated: safe argument conversion
    SayHelloTool.java            generated: schema + wiring
    SayHelloInput.java           generated: typed record of the arguments
    SayHelloOutput.java          generated: typed record of structuredContent
    SayHelloHandler.java         generated: the interface you implement
    SayHelloHandlerImpl.java     YOURS: business logic, never overwritten
README.md, mcp-host-config.json  generated
```

If you delete a tool, its `HandlerImpl` is moved to `removed-handlers/` instead of being deleted.

## Run it

Requirements: JDK 21+ and Maven 3.9+ (Maven is also used by the **Build** button).

```bash
mvn package                      # downloads Node once, builds the React app into the jar
java -jar target/mcp-studio-0.1.0.jar
```

Open http://127.0.0.1:8484. A sample `hello-world-server` project is created on first start.

The flow is: design tools, click **Build & Run**, and the Inspector starts the jar and lists its tools.
Then fill in the form and call a tool.

### Develop the UI with hot reload

```bash
mvn spring-boot:run -DskipFrontend      # backend on :8484
cd frontend && npm install && npm run dev  # UI on :5173, proxies /api and /ws
```

## Configuration

| Property | Env var | Default |
|---|---|---|
| `server.port` | `SERVER_PORT` | `8484` |
| `server.address` | `SERVER_ADDRESS` | `127.0.0.1` |
| `mcpstudio.data-dir` | `MCPSTUDIO_DATA_DIR` | `~/.mcp-studio` (projects + workspaces) |
| `mcpstudio.maven-command` | `MCPSTUDIO_MAVEN_COMMAND` | `mvn` (`mvn.cmd` on Windows) |
| `mcpstudio.access-token` | `MCPSTUDIO_ACCESS_TOKEN` | empty |

## Security: read before deploying

MCP Studio **runs commands on the machine it runs on**: the Inspector starts any command you type, and
Build runs Maven. That is why it listens on `127.0.0.1` by default.

If you host it (for example behind a reverse proxy at a public URL):

- Always set `MCPSTUDIO_ACCESS_TOKEN`. Every API and WebSocket call must then send it, and the UI asks for it once.
- Treat it like SSH access to that machine. Run it in a container or a throwaway VM, never on a box with secrets.
- Put HTTPS in front of it.

```bash
docker build -t mcp-studio .
docker run -p 8484:8484 -e MCPSTUDIO_ACCESS_TOKEN=change-me -v mcp-studio-data:/data mcp-studio
```

## How the Inspector talks to your server

Spec 2026-07-28 has no session and no `initialize`. Each request carries its own metadata:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientInfo": { "name": "mcp-studio", "version": "0.1.0" },
      "io.modelcontextprotocol/clientCapabilities": {}
    }
  }
}
```

The Inspector adds `_meta` for you, unless you send a **raw** message, which goes out exactly as typed.
Anything your server prints to **stdout** that is not JSON-RPC is flagged, because it breaks the protocol.
Log to `System.err` instead.

## Architecture

```
React (Vite, TypeScript)  ──REST /api──►  Spring Boot
          ▲                                 ├─ ProjectStore       JSON files in data-dir/projects
          │                                 ├─ CodeGenerator      server project + typed client
          └──── WebSocket /ws/events ◄──────├─ WorkspaceService   write, build (mvn), zip
                                            ├─ SessionManager     one InspectorSession per process
                                            └─ EventBus           JSON-RPC, stderr, build output
```

## Roadmap ideas

Resources and prompts designers, HTTP transport, saved test cases, LLM playground, and importing an existing server into the designer.
