package dev.mcpstudio.inspector;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Splits a command line the way a shell would for simple cases (quotes, spaces). */
public final class CommandLine {

    private CommandLine() {
    }

    public static List<String> split(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inToken = false;
        char quote = 0;
        String s = line == null ? "" : line.trim();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (quote != 0) {
                if (c == quote) {
                    quote = 0;
                }
                else {
                    cur.append(c);
                }
            }
            else if (c == '"' || c == '\'') {
                quote = c;
                inToken = true;
            }
            else if (Character.isWhitespace(c)) {
                if (inToken) {
                    out.add(cur.toString());
                    cur.setLength(0);
                    inToken = false;
                }
            }
            else {
                cur.append(c);
                inToken = true;
            }
        }
        if (inToken) {
            out.add(cur.toString());
        }
        return out;
    }

    /** Adds a JDWP agent right after the java executable so an IDE can attach. */
    public static List<String> withDebug(List<String> cmd, int port) {
        if (cmd.isEmpty() || !isJava(cmd.get(0))) {
            return cmd;
        }
        if (cmd.stream().anyMatch(a -> a.startsWith("-agentlib:jdwp"))) {
            return cmd;
        }
        List<String> out = new ArrayList<>(cmd);
        out.add(1, "-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:" + port);
        return out;
    }

    public static boolean isJava(String exe) {
        String n = exe.replace('\\', '/');
        n = n.substring(n.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
        return n.equals("java") || n.equals("java.exe") || n.equals("javaw.exe");
    }

    public static String join(List<String> cmd) {
        List<String> parts = new ArrayList<>();
        for (String a : cmd) {
            parts.add(a.isEmpty() || a.contains(" ") ? "\"" + a + "\"" : a);
        }
        return String.join(" ", parts);
    }
}
