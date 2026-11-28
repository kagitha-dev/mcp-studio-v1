package dev.mcpstudio.config;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * MCP Studio starts processes on the machine it runs on. When it is reachable by anyone but you,
 * set mcpstudio.access-token and every /api call must send it (header X-Studio-Token).
 */
@Component
public class AccessTokenFilter extends OncePerRequestFilter {

    private final StudioSettings settings;

    public AccessTokenFilter(StudioSettings settings) {
        this.settings = settings;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        String expected = settings.accessToken();
        if (expected.isEmpty() || !path.startsWith("/api/") || path.equals("/api/info")) {
            chain.doFilter(request, response);
            return;
        }
        String token = request.getHeader("X-Studio-Token");
        if (token == null) {
            token = queryParam(request.getQueryString(), "token");
        }
        if (!expected.equals(token)) {
            response.setStatus(401);
            response.setContentType("application/json");
            response.getWriter().write("{\"error\":\"Access token required\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    public static String queryParam(String query, String name) {
        if (query == null) {
            return null;
        }
        for (String part : query.split("&")) {
            int eq = part.indexOf('=');
            String k = eq < 0 ? part : part.substring(0, eq);
            if (k.equals(name)) {
                return eq < 0 ? "" : URLDecoder.decode(part.substring(eq + 1), StandardCharsets.UTF_8);
            }
        }
        return null;
    }
}
