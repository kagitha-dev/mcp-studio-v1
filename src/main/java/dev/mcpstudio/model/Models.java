package dev.mcpstudio.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * The project model: one JSON document per project. The designer edits it,
 * the code generators read it and the inspector compares the running server with it.
 */
public final class Models {

    private Models() {
    }

    public static final List<String> PARAM_TYPES = List.of("string", "integer", "number", "boolean", "enum", "array", "object");
    public static final List<String> FIELD_TYPES = List.of("string", "integer", "number", "boolean", "array", "object");

    public record Project(String id, ServerInfo server, List<ToolDef> tools, RunConfig run, Instant updatedAt) {

        public Project normalized() {
            List<ToolDef> ts = new ArrayList<>();
            if (tools != null) {
                for (ToolDef t : tools) {
                    if (t != null) {
                        ts.add(t.normalized());
                    }
                }
            }
            return new Project(id, (server == null ? ServerInfo.defaults() : server).normalized(), ts,
                    (run == null ? RunConfig.defaults() : run).normalized(), updatedAt);
        }

        public Project withId(String newId) {
            return new Project(newId, server, tools, run, updatedAt);
        }

        public Project touched() {
            return new Project(id, server, tools, run, Instant.now());
        }
    }

    public record ServerInfo(String name, String version, String basePackage, String description, String sdkVersion,
            String javaVersion) {

        public static ServerInfo defaults() {
            return new ServerInfo("my-mcp-server", "1.0.0", "org.example", "", "2.2.0", "21");
        }

        public ServerInfo normalized() {
            ServerInfo d = defaults();
            return new ServerInfo(blank(name) ? d.name() : name.trim(), blank(version) ? d.version() : version.trim(),
                    blank(basePackage) ? d.basePackage() : basePackage.trim(), description == null ? "" : description,
                    blank(sdkVersion) ? d.sdkVersion() : sdkVersion.trim(),
                    blank(javaVersion) ? d.javaVersion() : javaVersion.trim());
        }
    }

    public record ToolDef(String name, String title, String description, List<ParamDef> params, List<FieldDef> output,
            ToolAnnotations annotations) {

        public ToolDef normalized() {
            List<ParamDef> ps = new ArrayList<>();
            if (params != null) {
                params.stream().filter(p -> p != null && !blank(p.name())).map(ParamDef::normalized).forEach(ps::add);
            }
            List<FieldDef> fs = new ArrayList<>();
            if (output != null) {
                output.stream().filter(f -> f != null && !blank(f.name())).map(FieldDef::normalized).forEach(fs::add);
            }
            return new ToolDef(blank(name) ? "newTool" : name.trim(), title == null ? "" : title,
                    description == null ? "" : description, ps, fs,
                    annotations == null ? new ToolAnnotations(false, false, false, false) : annotations);
        }
    }

    public record ParamDef(String name, String type, boolean required, String description, List<String> enumValues) {

        public ParamDef normalized() {
            String t = PARAM_TYPES.contains(type) ? type : "string";
            return new ParamDef(name.trim(), t, required, description == null ? "" : description,
                    enumValues == null ? List.of() : enumValues.stream().filter(v -> !blank(v)).map(String::trim).toList());
        }
    }

    public record FieldDef(String name, String type, boolean required, String description) {

        public FieldDef normalized() {
            return new FieldDef(name.trim(), FIELD_TYPES.contains(type) ? type : "string", required,
                    description == null ? "" : description);
        }
    }

    public record ToolAnnotations(boolean readOnlyHint, boolean destructiveHint, boolean idempotentHint,
            boolean openWorldHint) {
    }

    /** Last used launch settings for the inspector. */
    public record RunConfig(String command, String workingDir, boolean debug, int debugPort, String protocolVersion) {

        public static RunConfig defaults() {
            return new RunConfig("", "", false, 5005, "2026-07-28");
        }

        public RunConfig normalized() {
            return new RunConfig(command == null ? "" : command, workingDir == null ? "" : workingDir, debug,
                    debugPort <= 0 ? 5005 : debugPort, blank(protocolVersion) ? "2026-07-28" : protocolVersion.trim());
        }
    }

    public static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
