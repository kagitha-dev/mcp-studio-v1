package dev.mcpstudio.web;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import dev.mcpstudio.inspector.EventBus;
import dev.mcpstudio.inspector.InspectorSession;
import dev.mcpstudio.inspector.SessionManager;
import dev.mcpstudio.inspector.SessionManager.StartRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/sessions")
public class SessionController {

    public record RpcRequest(String method, ObjectNode params, Integer timeoutSeconds) {
    }

    public record RawRequest(String json, Integer timeoutSeconds) {
    }

    private final SessionManager sessions;
    private final EventBus bus;

    public SessionController(SessionManager sessions, EventBus bus) {
        this.sessions = sessions;
        this.bus = bus;
    }

    @GetMapping
    public List<Map<String, Object>> list() {
        return sessions.all().stream().map(InspectorSession::describe).toList();
    }

    @PostMapping
    public Map<String, Object> start(@RequestBody StartRequest req) throws Exception {
        return sessions.start(req).describe();
    }

    @GetMapping("/{id}")
    public Map<String, Object> get(@PathVariable String id) {
        return session(id).describe();
    }

    @GetMapping("/{id}/events")
    public List<Map<String, Object>> events(@PathVariable String id) {
        return bus.history("session:" + id);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> stop(@PathVariable String id) {
        return sessions.stop(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    /** Sends a request with 2026-07-28 _meta added and waits for the response. */
    @PostMapping("/{id}/request")
    public JsonNode request(@PathVariable String id, @RequestBody RpcRequest req) throws Exception {
        if (req.method() == null || req.method().isBlank()) {
            throw new IllegalArgumentException("method is required");
        }
        return await(session(id).request(req.method(), req.params()).get(timeout(req.timeoutSeconds()),
                TimeUnit.SECONDS));
    }

    /** Sends any JSON text as is. Returns the response for requests, null for notifications. */
    @PostMapping("/{id}/raw")
    public JsonNode raw(@PathVariable String id, @RequestBody RawRequest req) throws Exception {
        return await(session(id).sendRaw(req.json()).get(timeout(req.timeoutSeconds()), TimeUnit.SECONDS));
    }

    private static JsonNode await(JsonNode node) {
        return node;
    }

    private static long timeout(Integer t) {
        return t == null || t <= 0 ? 30 : Math.min(t, 600);
    }

    private InspectorSession session(String id) {
        return sessions.get(id).orElseThrow(() -> new NoSuchElementException("Session " + id + " not found"));
    }

    @org.springframework.web.bind.annotation.ExceptionHandler(TimeoutException.class)
    public ResponseEntity<Map<String, String>> timeout(TimeoutException e) {
        return ResponseEntity.status(504).body(Map.of("error",
                "No response from the server in time. If you are paused on a breakpoint, resume and try again."));
    }

    @org.springframework.web.bind.annotation.ExceptionHandler(ExecutionException.class)
    public ResponseEntity<Map<String, String>> failed(ExecutionException e) {
        String msg = e.getCause() == null ? e.getMessage() : e.getCause().getMessage();
        return ResponseEntity.status(502).body(Map.of("error", msg == null ? "Request failed" : msg));
    }
}
