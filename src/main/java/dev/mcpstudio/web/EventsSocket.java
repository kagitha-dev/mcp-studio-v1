package dev.mcpstudio.web;

import java.io.IOException;
import java.net.URI;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import com.fasterxml.jackson.databind.ObjectMapper;

import dev.mcpstudio.config.AccessTokenFilter;
import dev.mcpstudio.config.StudioSettings;
import dev.mcpstudio.inspector.EventBus;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/** Pushes every EventBus event (JSON-RPC traffic, stderr, build output) to connected browsers. */
@Component
public class EventsSocket extends TextWebSocketHandler {

    private final Map<String, WebSocketSession> clients = new ConcurrentHashMap<>();
    private final ObjectMapper mapper = new ObjectMapper();
    private final StudioSettings settings;

    public EventsSocket(EventBus bus, StudioSettings settings) {
        this.settings = settings;
        bus.subscribe(this::broadcast);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        if (!settings.accessToken().isEmpty()) {
            URI uri = session.getUri();
            String token = AccessTokenFilter.queryParam(uri == null ? null : uri.getRawQuery(), "token");
            if (!settings.accessToken().equals(token)) {
                session.close(CloseStatus.POLICY_VIOLATION.withReason("Invalid access token"));
                return;
            }
        }
        clients.put(session.getId(), new ConcurrentWebSocketSessionDecorator(session, 5000, 4 * 1024 * 1024));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        clients.remove(session.getId());
    }

    private void broadcast(Map<String, Object> event) {
        if (clients.isEmpty()) {
            return;
        }
        String json;
        try {
            json = mapper.writeValueAsString(event);
        }
        catch (IOException e) {
            return;
        }
        TextMessage msg = new TextMessage(json);
        for (WebSocketSession s : clients.values()) {
            try {
                if (s.isOpen()) {
                    s.sendMessage(msg);
                }
            }
            catch (IOException | IllegalStateException e) {
                clients.remove(s.getId());
            }
        }
    }
}
