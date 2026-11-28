package dev.mcpstudio.config;

import dev.mcpstudio.web.EventsSocket;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final EventsSocket events;

    public WebSocketConfig(EventsSocket events) {
        this.events = events;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // Same origin in production; the Vite dev server proxies /ws in development.
        registry.addHandler(events, "/ws/events").setAllowedOriginPatterns("*");
    }
}
