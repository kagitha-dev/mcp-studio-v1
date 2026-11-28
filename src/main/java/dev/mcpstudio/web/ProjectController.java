package dev.mcpstudio.web;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import dev.mcpstudio.model.Models.Project;
import dev.mcpstudio.store.ProjectStore;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectStore store;

    public ProjectController(ProjectStore store) {
        this.store = store;
    }

    @GetMapping
    public List<Project> list() {
        return store.list();
    }

    @GetMapping("/{id}")
    public Project get(@PathVariable String id) {
        return store.get(id).orElseThrow(() -> new NoSuchElementException("Project " + id + " not found"));
    }

    /** Body: {"name": "my-server"} for a blank project, or a full project to import. */
    @PostMapping
    public Project create(@RequestBody Map<String, Object> body) {
        if (body.containsKey("server")) {
            Project p = store.mapper().convertValue(body, Project.class);
            return store.save(p.withId(null));
        }
        Object name = body.get("name");
        return store.save(ProjectStore.blank(name == null ? null : name.toString()));
    }

    @PutMapping("/{id}")
    public Project update(@PathVariable String id, @RequestBody Project project) {
        get(id);
        return store.save(project.withId(id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        return store.delete(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
