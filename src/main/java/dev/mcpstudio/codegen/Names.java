package dev.mcpstudio.codegen;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Turns user supplied names into valid Java identifiers, class names and Maven ids. */
public final class Names {

    private static final Set<String> RESERVED = Set.of("abstract", "assert", "boolean", "break", "byte", "case",
            "catch", "char", "class", "const", "continue", "default", "do", "double", "else", "enum", "extends", "final",
            "finally", "float", "for", "goto", "if", "implements", "import", "instanceof", "int", "interface", "long",
            "native", "new", "package", "private", "protected", "public", "return", "short", "static", "strictfp",
            "super", "switch", "synchronized", "this", "throw", "throws", "transient", "try", "void", "volatile",
            "while", "true", "false", "null", "record", "var", "yield", "sealed", "permits");

    private Names() {
    }

    static List<String> words(String raw) {
        List<String> words = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        String s = raw == null ? "" : raw;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (!Character.isLetterOrDigit(c)) {
                flush(words, cur);
                continue;
            }
            // split camelCase boundaries: fooBar -> foo, Bar
            if (Character.isUpperCase(c) && cur.length() > 0 && Character.isLowerCase(cur.charAt(cur.length() - 1))) {
                flush(words, cur);
            }
            cur.append(c);
        }
        flush(words, cur);
        return words;
    }

    private static void flush(List<String> words, StringBuilder cur) {
        if (cur.length() > 0) {
            words.add(cur.toString());
            cur.setLength(0);
        }
    }

    private static String cap(String w) {
        return w.isEmpty() ? w : Character.toUpperCase(w.charAt(0)) + w.substring(1);
    }

    /** "say_hello" / "sayHello" / "Say Hello" -> "SayHello" */
    public static String pascal(String raw) {
        StringBuilder b = new StringBuilder();
        for (String w : words(raw)) {
            b.append(cap(w));
        }
        String out = b.length() == 0 ? "Tool" : b.toString();
        return Character.isDigit(out.charAt(0)) ? "T" + out : out;
    }

    /** Valid lower camel case Java identifier (for fields, record components, methods). */
    public static String camel(String raw) {
        String p = pascal(raw);
        String out = Character.toLowerCase(p.charAt(0)) + p.substring(1);
        return RESERVED.contains(out) ? out + "Value" : out;
    }

    /** Maven artifactId / file name: lower case words joined by dashes. */
    public static String kebab(String raw) {
        List<String> ws = words(raw);
        if (ws.isEmpty()) {
            return "mcp-server";
        }
        return String.join("-", ws.stream().map(w -> w.toLowerCase(Locale.ROOT)).toList());
    }

    /** Keeps only valid package segments: "org.Example-x.1a" -> "org.examplex.p1a" */
    public static String packageName(String raw) {
        List<String> segs = new ArrayList<>();
        for (String seg : (raw == null ? "" : raw).split("\\.")) {
            String clean = seg.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "");
            if (clean.isEmpty()) {
                continue;
            }
            if (Character.isDigit(clean.charAt(0))) {
                clean = "p" + clean;
            }
            if (RESERVED.contains(clean)) {
                clean = clean + "_";
            }
            segs.add(clean);
        }
        return segs.isEmpty() ? "org.example" : String.join(".", segs);
    }

    /** Java string literal with quotes. */
    public static String str(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : (s == null ? "" : s).toCharArray()) {
            switch (c) {
                case '\\' -> b.append("\\\\");
                case '"' -> b.append("\\\"");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default -> {
                    if (c < 0x20) {
                        b.append(String.format("\\u%04x", (int) c));
                    }
                    else {
                        b.append(c);
                    }
                }
            }
        }
        return b.append('"').toString();
    }

    /** Text safe to place inside a Javadoc or line comment. */
    public static String comment(String s) {
        return (s == null ? "" : s).replace("*/", "* /").replace('\n', ' ').replace('\r', ' ').trim();
    }

    /** Escapes text placed inside a Java text block. */
    public static String textBlock(String s) {
        return s.replace("\\", "\\\\").replace("\"\"\"", "\\\"\"\"");
    }

    /** Valid XML text. */
    public static String xml(String s) {
        return (s == null ? "" : s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
