package dev.mcpstudio.store;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;

import dev.mcpstudio.config.StudioSettings;
import dev.mcpstudio.model.Models.FieldDef;
import dev.mcpstudio.model.Models.ParamDef;
import dev.mcpstudio.model.Models.Project;
import dev.mcpstudio.model.Models.RunConfig;
import dev.mcpstudio.model.Models.ServerInfo;
import dev.mcpstudio.model.Models.ToolAnnotations;
import dev.mcpstudio.model.Models.ToolDef;
import org.springframework.stereotype.Service;

/** Stores each project as a pretty printed JSON file under {dataDir}/projects. */
@Service
public class ProjectStore {

    private final Path dir;
    private final ObjectMapper mapper;

    public ProjectStore(StudioSettings settings) {
        this.dir = settings.projectsDir();
        this.mapper = new ObjectMapper().registerModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .enable(SerializationFeature.INDENT_OUTPUT)
                .configure(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
        try {
            Files.createDirectories(dir);
            boolean empty;
            try (Stream<Path> s = Files.list(dir)) {
                empty = s.noneMatch(p -> p.toString().endsWith(".json"));
            }
            if (empty) {
                save(sample());
            }
        }
        catch (IOException e) {
            throw new UncheckedIOException("Cannot use data directory " + dir, e);
        }
    }

    public synchronized List<Project> list() {
        List<Project> out = new ArrayList<>();
        try (Stream<Path> s = Files.list(dir)) {
            for (Path p : s.filter(f -> f.toString().endsWith(".json")).toList()) {
                try {
                    out.add(mapper.readValue(p.toFile(), Project.class).normalized());
                }
                catch (IOException ignored) {
                    // skip unreadable files
                }
            }
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        out.sort(Comparator.comparing((Project p) -> p.updatedAt() == null ? Instant.EPOCH : p.updatedAt()).reversed());
        return out;
    }

    public synchronized Optional<Project> get(String id) {
        Path f = file(id);
        if (!Files.exists(f)) {
            return Optional.empty();
        }
        try {
            return Optional.of(mapper.readValue(f.toFile(), Project.class).normalized());
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public synchronized Project save(Project project) {
        Project p = project.normalized();
        if (p.id() == null || p.id().isBlank()) {
            p = p.withId(UUID.randomUUID().toString().substring(0, 8));
        }
        p = p.touched();
        try {
            mapper.writeValue(file(p.id()).toFile(), p);
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return p;
    }

    public synchronized boolean delete(String id) {
        try {
            return Files.deleteIfExists(file(id));
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public ObjectMapper mapper() {
        return mapper;
    }

    private Path file(String id) {
        if (id == null || !id.matches("[A-Za-z0-9_-]{1,64}")) {
            throw new IllegalArgumentException("Invalid project id");
        }
        return dir.resolve(id + ".json");
    }

    public static Project blank(String name) {
        ServerInfo s = ServerInfo.defaults();
        return new Project(null, new ServerInfo(name == null || name.isBlank() ? s.name() : name, s.version(),
                s.basePackage(), "", s.sdkVersion(), s.javaVersion()), List.of(), RunConfig.defaults(), null);
    }

    public static Project sample() {
        ToolDef hello = new ToolDef("sayHello", "Say hello", "Greets a person by name",
                List.of(new ParamDef("name", "string", true, "Name of the person to greet", List.of())),
                List.of(new FieldDef("message", "string", true, "The greeting")),
                new ToolAnnotations(true, false, true, false));
        ToolDef add = new ToolDef("addNumbers", "Add numbers", "Adds two numbers and returns the sum",
                List.of(new ParamDef("a", "number", true, "First number", List.of()),
                        new ParamDef("b", "number", true, "Second number", List.of())),
                List.of(new FieldDef("sum", "number", true, "a + b")),
                new ToolAnnotations(true, false, true, false));
        return new Project("hello-world", new ServerInfo("hello-world-server", "1.0.0", "org.example",
                "Hello world MCP server built with MCP Studio", "2.2.0", "21"), List.of(hello, add),
                RunConfig.defaults(), Instant.now());
    }
}
