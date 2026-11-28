package dev.mcpstudio.config;

import java.nio.file.Path;
import java.util.Locale;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Settings from application.properties, environment variables or command line flags. */
@Component
public class StudioSettings {

    private final Path dataDir;
    private final String mavenCommand;
    private final String accessToken;

    public StudioSettings(@Value("${mcpstudio.data-dir:${user.home}/.mcp-studio}") String dataDir,
            @Value("${mcpstudio.maven-command:}") String mavenCommand,
            @Value("${mcpstudio.access-token:}") String accessToken,
            @Value("${server.address:}") String serverAddress) {
        this.dataDir = Path.of(dataDir).toAbsolutePath().normalize();
        this.mavenCommand = mavenCommand == null || mavenCommand.isBlank() ? defaultMaven() : mavenCommand.trim();
        this.accessToken = accessToken == null ? "" : accessToken.trim();
        boolean local = serverAddress == null || serverAddress.isBlank() || serverAddress.equals("127.0.0.1")
                || serverAddress.equals("localhost") || serverAddress.equals("::1");
        if (!local && this.accessToken.isEmpty()) {
            System.err.println("""

                    WARNING: MCP Studio is listening on %s without an access token.
                    Anyone who can reach it can run commands on this machine.
                    Set mcpstudio.access-token (env MCPSTUDIO_ACCESS_TOKEN).
                    """.formatted(serverAddress));
        }
    }

    public Path dataDir() {
        return dataDir;
    }

    public Path projectsDir() {
        return dataDir.resolve("projects");
    }

    public Path workspacesDir() {
        return dataDir.resolve("workspaces");
    }

    public String mavenCommand() {
        return mavenCommand;
    }

    public String accessToken() {
        return accessToken;
    }

    public static boolean isWindows() {
        return System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
    }

    private static String defaultMaven() {
        return isWindows() ? "mvn.cmd" : "mvn";
    }
}
