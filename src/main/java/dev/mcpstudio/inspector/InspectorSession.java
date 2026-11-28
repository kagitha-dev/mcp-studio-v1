package dev.mcpstudio.inspector;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * One running MCP server process spoken to over stdio.
 *
 * Every JSON-RPC line written to stdin or read from stdout is published as an event, so the
 * browser sees exactly what goes over the wire. Requests made through {@link #request} get the
 * per-request _meta fields required by spec 2026-07-28 (there is no initialize handshake).
 */
public class InspectorSession {

    public static final String CLIENT_NAME = "mcp-studio";
    public static final String CLIENT_VERSION = "0.1.0";

    private record Pending(String method, String toolName, long startNanos, CompletableFuture<JsonNode> future) {
    }

    private final String id;
    private final String projectId;
    private final List<String> command;
    private final File workingDir;
    private final String protocolVersion;
    private final boolean debug;
    private final int debugPort;
    private final EventBus bus;
    private final ObjectMapper mapper;
    private final Map<String, Pending> pending = new ConcurrentHashMap<>();
    private final AtomicLong nextId = new AtomicLong(1);
    private final long startedAt = System.currentTimeMillis();

    private volatile Process process;
    private volatile BufferedWriter stdin;
    private volatile Integer exitCode;

    public InspectorSession(String id, String projectId, List<String> command, File workingDir,
            String protocolVersion, boolean debug, int debugPort, EventBus bus, ObjectMapper mapper) {
        this.id = id;
        this.projectId = projectId;
        this.command = List.copyOf(command);
        this.workingDir = workingDir;
        this.protocolVersion = protocolVersion;
        this.debug = debug;
        this.debugPort = debugPort;
        this.bus = bus;
        this.mapper = mapper;
    }

    public String channel() {
        return "session:" + id;
    }

    public synchronized void start() throws IOException {
        ProcessBuilder pb = new ProcessBuilder(command);
        if (workingDir != null) {
            pb.directory(workingDir);
        }
        status("starting", Map.of("command", CommandLine.join(command)));
        process = pb.start();
        stdin = new BufferedWriter(new OutputStreamWriter(process.getOutputStream(), StandardCharsets.UTF_8));
        thread("stdout", () -> pump(process.getInputStream(), true));
        thread("stderr", () -> pump(process.getErrorStream(), false));
        thread("exit", () -> {
            try {
                int code = process.waitFor();
                exitCode = code;
                pending.values().forEach(p -> p.future().completeExceptionally(
                        new IllegalStateException("Server process exited with code " + code)));
                pending.clear();
                status("exited", Map.of("exitCode", code));
            }
            catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        status("running", Map.of("pid", process.pid()));
    }

    private void thread(String name, Runnable r) {
        Thread t = new Thread(r, "inspector-" + id + "-" + name);
        t.setDaemon(true);
        t.start();
    }

    private void pump(InputStream in, boolean stdout) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) {
                if (stdout) {
                    onStdout(line);
                }
                else {
                    bus.publish(channel(), "stderr", Map.of("text", line));
                }
            }
        }
        catch (IOException ignored) {
            // stream closed when the process ends
        }
    }

    private void onStdout(String line) {
        if (line.isBlank()) {
            return;
        }
        JsonNode msg;
        try {
            msg = mapper.readTree(line);
        }
        catch (IOException e) {
            msg = null;
        }
        if (msg == null || !msg.isObject()) {
            // Anything on stdout that is not JSON-RPC breaks the protocol: usually a System.out.println.
            bus.publish(channel(), "stdout", Map.of("text", line,
                    "warning", "Not a JSON-RPC message. Servers must log to stderr, never stdout."));
            return;
        }
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("direction", "in");
        f.put("json", line);
        f.put("bytes", line.getBytes(StandardCharsets.UTF_8).length);
        boolean hasId = msg.has("id") && !msg.get("id").isNull();
        if (msg.has("method")) {
            f.put("method", msg.get("method").asText());
            f.put("rpcType", hasId ? "request" : "notification");
            if (hasId) {
                f.put("id", msg.get("id").asText());
            }
        }
        else if (hasId) {
            String rid = msg.get("id").asText();
            f.put("id", rid);
            boolean error = msg.has("error");
            f.put("rpcType", error ? "error" : "response");
            Pending p = pending.remove(rid);
            if (p != null) {
                f.put("method", p.method());
                if (p.toolName() != null) {
                    f.put("toolName", p.toolName());
                }
                f.put("latencyMs", Math.round((System.nanoTime() - p.startNanos()) / 1_000_00.0) / 10.0);
                p.future().complete(msg);
            }
            if (error) {
                f.put("errorMessage", msg.path("error").path("message").asText(""));
            }
            else if (msg.path("result").path("isError").asBoolean(false)) {
                f.put("toolError", true);
            }
        }
        else {
            f.put("rpcType", "unknown");
        }
        bus.publish(channel(), "rpc", f);
    }

    /** Sends a request with the 2026-07-28 _meta fields filled in. */
    public CompletableFuture<JsonNode> request(String method, ObjectNode params) throws IOException {
        ObjectNode p = params == null ? mapper.createObjectNode() : params.deepCopy();
        ObjectNode meta = p.has("_meta") && p.get("_meta").isObject() ? (ObjectNode) p.get("_meta") : p.putObject("_meta");
        if (!meta.has("io.modelcontextprotocol/protocolVersion")) {
            meta.put("io.modelcontextprotocol/protocolVersion", protocolVersion);
        }
        if (!meta.has("io.modelcontextprotocol/clientInfo")) {
            meta.putObject("io.modelcontextprotocol/clientInfo").put("name", CLIENT_NAME).put("version", CLIENT_VERSION);
        }
        if (!meta.has("io.modelcontextprotocol/clientCapabilities")) {
            meta.putObject("io.modelcontextprotocol/clientCapabilities");
        }
        ObjectNode msg = mapper.createObjectNode();
        msg.put("jsonrpc", "2.0");
        long rid = nextId.getAndIncrement();
        msg.put("id", rid);
        msg.put("method", method);
        msg.set("params", p);
        return send(msg);
    }

    /** Sends any JSON text as is (the raw editor). */
    public CompletableFuture<JsonNode> sendRaw(String json) throws IOException {
        JsonNode node = mapper.readTree(json);
        if (node == null || !node.isObject()) {
            throw new IllegalArgumentException("A JSON-RPC message must be a JSON object");
        }
        JsonNode idNode = node.get("id");
        if (idNode != null && idNode.isNumber()) {
            // keep our own counter ahead of ids typed by hand
            nextId.updateAndGet(cur -> Math.max(cur, idNode.asLong() + 1));
        }
        return send((ObjectNode) node);
    }

    private CompletableFuture<JsonNode> send(ObjectNode msg) throws IOException {
        if (!isAlive()) {
            throw new IllegalStateException("The server process is not running");
        }
        String line = mapper.writeValueAsString(msg);
        boolean isRequest = msg.has("method") && msg.has("id") && !msg.get("id").isNull();
        CompletableFuture<JsonNode> future = new CompletableFuture<>();
        String method = msg.path("method").asText(null);
        String toolName = "tools/call".equals(method) ? msg.path("params").path("name").asText(null) : null;
        if (isRequest) {
            pending.put(msg.get("id").asText(), new Pending(method, toolName, System.nanoTime(), future));
        }
        else {
            future.complete(null);
        }
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("direction", "out");
        f.put("json", line);
        f.put("bytes", line.getBytes(StandardCharsets.UTF_8).length);
        if (method != null) {
            f.put("method", method);
        }
        if (toolName != null) {
            f.put("toolName", toolName);
        }
        if (msg.has("id")) {
            f.put("id", msg.get("id").asText());
        }
        f.put("rpcType", msg.has("method") ? (isRequest ? "request" : "notification") : "response");
        bus.publish(channel(), "rpc", f);
        synchronized (this) {
            stdin.write(line);
            stdin.write('\n');
            stdin.flush();
        }
        return future;
    }

    public boolean isAlive() {
        Process p = process;
        return p != null && p.isAlive();
    }

    public void stop() {
        Process p = process;
        if (p == null) {
            return;
        }
        try {
            if (stdin != null) {
                stdin.close();
            }
        }
        catch (IOException ignored) {
            // already closed
        }
        try {
            if (!p.waitFor(2, TimeUnit.SECONDS)) {
                p.destroy();
                if (!p.waitFor(2, TimeUnit.SECONDS)) {
                    p.destroyForcibly();
                }
            }
        }
        catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            p.destroyForcibly();
        }
    }

    private void status(String state, Map<String, Object> extra) {
        Map<String, Object> f = new LinkedHashMap<>(extra);
        f.put("state", state);
        bus.publish(channel(), "status", f);
    }

    public Map<String, Object> describe() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("projectId", projectId);
        m.put("channel", channel());
        m.put("command", CommandLine.join(command));
        m.put("workingDir", workingDir == null ? null : workingDir.getAbsolutePath());
        m.put("protocolVersion", protocolVersion);
        m.put("debug", debug);
        m.put("debugPort", debugPort);
        m.put("alive", isAlive());
        m.put("pid", process == null ? null : process.pid());
        m.put("exitCode", exitCode);
        m.put("startedAt", startedAt);
        return m;
    }

    public String id() {
        return id;
    }
}
