package dev.mcpstudio.workspace;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import dev.mcpstudio.codegen.CodeGenerator;
import dev.mcpstudio.codegen.CodeGenerator.GeneratedFile;
import dev.mcpstudio.config.StudioSettings;
import dev.mcpstudio.inspector.EventBus;
import dev.mcpstudio.model.Models.Project;
import org.springframework.stereotype.Service;

/**
 * The folder where a project's server code lives on disk: {dataDir}/workspaces/{projectId}.
 * Generated files are rewritten on every sync; files owned by the user are created once and kept.
 */
@Service
public class WorkspaceService {

    private static final String MANIFEST = ".mcpstudio-generated";
    private static final String REMOVED = "removed-handlers";

    public record SyncResult(String dir, List<String> written, List<String> kept, List<String> removed) {
    }

    private final StudioSettings settings;
    private final CodeGenerator generator;
    private final EventBus bus;
    private final Set<String> building = ConcurrentHashMap.newKeySet();

    public WorkspaceService(StudioSettings settings, CodeGenerator generator, EventBus bus) {
        this.settings = settings;
        this.generator = generator;
        this.bus = bus;
    }

    public Path dir(String projectId) {
        if (projectId == null || !projectId.matches("[A-Za-z0-9_-]{1,64}")) {
            throw new IllegalArgumentException("Invalid project id");
        }
        return settings.workspacesDir().resolve(projectId);
    }

    public Path jar(Project p) {
        return dir(p.id()).resolve("target").resolve(CodeGenerator.artifactId(p.normalized().server()) + ".jar");
    }

    public Map<String, Object> info(Project p) {
        Path d = dir(p.id());
        Path jar = jar(p);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dir", d.toString());
        m.put("exists", Files.isDirectory(d));
        m.put("jar", jar.toString());
        m.put("jarExists", Files.exists(jar));
        m.put("building", building.contains(p.id()));
        m.put("mavenCommand", settings.mavenCommand());
        m.put("runCommand", "java -jar " + quote(jar.toString()));
        try {
            m.put("jarModified", Files.exists(jar) ? Files.getLastModifiedTime(jar).toMillis() : null);
        }
        catch (IOException e) {
            m.put("jarModified", null);
        }
        return m;
    }

    private static String quote(String s) {
        return s.contains(" ") ? "\"" + s + "\"" : s;
    }

    /** Writes the generated project into the workspace, keeping the user's files. */
    public synchronized SyncResult sync(Project p) {
        Path d = dir(p.id());
        List<String> written = new ArrayList<>();
        List<String> kept = new ArrayList<>();
        List<String> removed = new ArrayList<>();
        try {
            Files.createDirectories(d);
            List<GeneratedFile> files = generator.server(p);
            Set<String> now = new java.util.LinkedHashSet<>();
            for (GeneratedFile f : files) {
                Path target = resolve(d, f.path());
                now.add(f.path());
                if (CodeGenerator.USER.equals(f.owner()) && Files.exists(target)) {
                    kept.add(f.path());
                    continue;
                }
                Files.createDirectories(target.getParent());
                Files.writeString(target, f.content(), StandardCharsets.UTF_8);
                written.add(f.path());
            }
            // Clean up files from tools that no longer exist.
            Path manifest = d.resolve(MANIFEST);
            if (Files.exists(manifest)) {
                for (String old : Files.readAllLines(manifest, StandardCharsets.UTF_8)) {
                    if (old.isBlank() || now.contains(old)) {
                        continue;
                    }
                    Path f = resolve(d, old);
                    if (!Files.exists(f)) {
                        continue;
                    }
                    if (old.endsWith("HandlerImpl.java")) {
                        // never delete the user's logic: park it outside src so the build still works
                        Path parked = d.resolve(REMOVED).resolve(f.getFileName().toString() + ".txt");
                        Files.createDirectories(parked.getParent());
                        Files.move(f, parked, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                        removed.add(old + " (moved to " + REMOVED + "/)");
                    }
                    else {
                        Files.delete(f);
                        removed.add(old);
                    }
                }
            }
            Files.write(manifest, now, StandardCharsets.UTF_8);
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return new SyncResult(d.toString(), written, kept, removed);
    }

    /** Zip of the project as it is in the workspace (with the user's code), else freshly generated. */
    public byte[] zip(Project p) {
        Path d = dir(p.id());
        String root = CodeGenerator.artifactId(p.normalized().server()) + "/";
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (GeneratedFile f : generator.server(p)) {
                String content = f.content();
                Path onDisk = d.resolve(f.path()).normalize();
                if (CodeGenerator.USER.equals(f.owner()) && onDisk.startsWith(d) && Files.exists(onDisk)) {
                    content = Files.readString(onDisk, StandardCharsets.UTF_8);
                }
                zip.putNextEntry(new ZipEntry(root + f.path()));
                zip.write(content.getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    public String readFile(String projectId, String path) {
        Path f = resolve(dir(projectId), path);
        try {
            return Files.exists(f) ? Files.readString(f, StandardCharsets.UTF_8) : null;
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public void writeFile(String projectId, String path, String content) {
        Path f = resolve(dir(projectId), path);
        try {
            Files.createDirectories(f.getParent());
            Files.writeString(f, content == null ? "" : content, StandardCharsets.UTF_8);
        }
        catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Path resolve(Path base, String rel) {
        if (rel == null || rel.isBlank()) {
            throw new IllegalArgumentException("Missing path");
        }
        Path f = base.resolve(rel).normalize();
        if (!f.startsWith(base)) {
            throw new IllegalArgumentException("Path is outside the workspace");
        }
        return f;
    }

    /** Runs "mvn package" in the workspace on a background thread; output goes to channel build:{id}. */
    public boolean build(Project p) {
        String id = p.id();
        if (!building.add(id)) {
            return false;
        }
        String channel = "build:" + id;
        bus.clear(channel);
        sync(p);
        Thread t = new Thread(() -> runBuild(p, channel), "build-" + id);
        t.setDaemon(true);
        t.start();
        return true;
    }

    private void runBuild(Project p, String channel) {
        long start = System.currentTimeMillis();
        List<String> cmd = List.of(settings.mavenCommand(), "-B", "-DskipTests", "package");
        bus.publish(channel, "status", Map.of("state", "running", "command", String.join(" ", cmd),
                "startedAt", Instant.now().toString()));
        int code = -1;
        try {
            Process proc = new ProcessBuilder(cmd).directory(dir(p.id()).toFile()).redirectErrorStream(true).start();
            proc.getOutputStream().close();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null) {
                    bus.publish(channel, "log", Map.of("text", line));
                }
            }
            code = proc.waitFor();
        }
        catch (IOException e) {
            bus.publish(channel, "log", Map.of("text", "Could not run Maven (" + settings.mavenCommand() + "): "
                    + e.getMessage() + ". Install Maven or set mcpstudio.maven-command."));
        }
        catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        finally {
            building.remove(p.id());
        }
        Path jar = jar(p);
        Map<String, Object> done = new LinkedHashMap<>();
        done.put("state", code == 0 && Files.exists(jar) ? "success" : "failed");
        done.put("exitCode", code);
        done.put("durationMs", System.currentTimeMillis() - start);
        done.put("jar", jar.toString());
        bus.publish(channel, "status", done);
    }
}
