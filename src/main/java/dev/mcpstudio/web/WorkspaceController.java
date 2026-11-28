package dev.mcpstudio.web;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import dev.mcpstudio.inspector.EventBus;
import dev.mcpstudio.model.Models.Project;
import dev.mcpstudio.store.ProjectStore;
import dev.mcpstudio.workspace.WorkspaceService;
import dev.mcpstudio.workspace.WorkspaceService.SyncResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/projects/{id}/workspace")
public class WorkspaceController {

    private final ProjectStore store;
    private final WorkspaceService workspace;
    private final EventBus bus;

    public WorkspaceController(ProjectStore store, WorkspaceService workspace, EventBus bus) {
        this.store = store;
        this.workspace = workspace;
        this.bus = bus;
    }

    private Project project(String id) {
        return store.get(id).orElseThrow(() -> new NoSuchElementException("Project " + id + " not found"));
    }

    @GetMapping
    public Map<String, Object> info(@PathVariable String id) {
        return workspace.info(project(id));
    }

    @PostMapping("/sync")
    public SyncResult sync(@PathVariable String id) {
        return workspace.sync(project(id));
    }

    @PostMapping("/build")
    public Map<String, Object> build(@PathVariable String id) {
        boolean started = workspace.build(project(id));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("started", started);
        m.put("channel", "build:" + id);
        if (!started) {
            m.put("message", "A build is already running");
        }
        return m;
    }

    @GetMapping("/build/log")
    public List<Map<String, Object>> buildLog(@PathVariable String id) {
        return bus.history("build:" + id);
    }

    @GetMapping("/file")
    public Map<String, Object> read(@PathVariable String id, @RequestParam String path) {
        project(id);
        String content = workspace.readFile(id, path);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("path", path);
        m.put("exists", content != null);
        m.put("content", content);
        return m;
    }

    @PutMapping("/file")
    public Map<String, Object> write(@PathVariable String id, @RequestParam String path,
            @RequestBody Map<String, String> body) {
        project(id);
        workspace.writeFile(id, path, body.get("content"));
        return Map.of("path", path, "saved", true);
    }
}
