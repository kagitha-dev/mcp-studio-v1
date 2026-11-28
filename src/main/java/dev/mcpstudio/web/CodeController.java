package dev.mcpstudio.web;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import dev.mcpstudio.codegen.CodeGenerator;
import dev.mcpstudio.codegen.CodeGenerator.GeneratedFile;
import dev.mcpstudio.model.Models.Project;
import dev.mcpstudio.store.ProjectStore;
import dev.mcpstudio.workspace.WorkspaceService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Code previews. POST variants generate from an unsaved project so the preview follows every keystroke. */
@RestController
@RequestMapping("/api")
public class CodeController {

    private final ProjectStore store;
    private final CodeGenerator generator;
    private final WorkspaceService workspace;

    public CodeController(ProjectStore store, CodeGenerator generator, WorkspaceService workspace) {
        this.store = store;
        this.generator = generator;
        this.workspace = workspace;
    }

    @PostMapping("/codegen/server")
    public List<GeneratedFile> previewServer(@RequestBody Project project) {
        return generator.server(project);
    }

    @PostMapping("/codegen/client")
    public List<GeneratedFile> previewClient(@RequestBody Project project) {
        return generator.client(project);
    }

    @PostMapping("/codegen/schemas")
    public Map<String, ?> schemas(@RequestBody Project project) {
        return generator.inputSchemas(project);
    }

    @GetMapping("/projects/{id}/download")
    public ResponseEntity<byte[]> download(@PathVariable String id) {
        Project p = store.get(id).orElseThrow(() -> new NoSuchElementException("Project " + id + " not found"));
        String name = CodeGenerator.artifactId(p.server()) + ".zip";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + "\"")
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(workspace.zip(p));
    }
}
