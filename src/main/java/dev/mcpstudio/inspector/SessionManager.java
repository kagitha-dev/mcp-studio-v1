package dev.mcpstudio.inspector;

import java.io.File;
import java.io.IOException;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;

/** Starts, tracks and stops inspector sessions. */
@Service
public class SessionManager {

    public record StartRequest(String projectId, String command, String workingDir, boolean debug, int debugPort,
            String protocolVersion) {
    }

    private final Map<String, InspectorSession> sessions = new ConcurrentHashMap<>();
    private final EventBus bus;
    private final ObjectMapper mapper = new ObjectMapper();

    public SessionManager(EventBus bus) {
        this.bus = bus;
    }

    public InspectorSession start(StartRequest req) throws IOException {
        List<String> cmd = CommandLine.split(req.command());
        if (cmd.isEmpty()) {
            throw new IllegalArgumentException("Enter the command that starts your server, e.g. java -jar target/server.jar");
        }
        int port = req.debugPort() > 0 ? req.debugPort() : 5005;
        if (req.debug()) {
            cmd = CommandLine.withDebug(cmd, port);
        }
        File dir = null;
        if (req.workingDir() != null && !req.workingDir().isBlank()) {
            dir = new File(req.workingDir());
            if (!dir.isDirectory()) {
                throw new IllegalArgumentException("Working directory does not exist: " + dir);
            }
        }
        String version = req.protocolVersion() == null || req.protocolVersion().isBlank() ? "2026-07-28"
                : req.protocolVersion().trim();
        String id = UUID.randomUUID().toString().substring(0, 8);
        InspectorSession s = new InspectorSession(id, req.projectId(), cmd, dir, version, req.debug(), port, bus, mapper);
        sessions.put(id, s);
        try {
            s.start();
        }
        catch (IOException e) {
            sessions.remove(id);
            throw new IOException("Could not start \"" + CommandLine.join(cmd) + "\": " + e.getMessage(), e);
        }
        return s;
    }

    public Optional<InspectorSession> get(String id) {
        return Optional.ofNullable(sessions.get(id));
    }

    public Collection<InspectorSession> all() {
        return sessions.values();
    }

    public boolean stop(String id) {
        InspectorSession s = sessions.remove(id);
        if (s == null) {
            return false;
        }
        s.stop();
        return true;
    }

    @PreDestroy
    public void stopAll() {
        sessions.values().forEach(InspectorSession::stop);
        sessions.clear();
    }
}
