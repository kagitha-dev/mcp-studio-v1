package dev.mcpstudio.web;

import java.util.LinkedHashMap;
import java.util.Map;

import dev.mcpstudio.config.StudioSettings;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InfoController {

    private final StudioSettings settings;

    public InfoController(StudioSettings settings) {
        this.settings = settings;
    }

    @GetMapping("/api/info")
    public Map<String, Object> info() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("studioVersion", "0.1.0");
        m.put("protocolVersion", "2026-07-28");
        m.put("dataDir", settings.dataDir().toString());
        m.put("mavenCommand", settings.mavenCommand());
        m.put("javaVersion", System.getProperty("java.version"));
        m.put("os", System.getProperty("os.name"));
        m.put("tokenRequired", !settings.accessToken().isEmpty());
        return m;
    }
}
