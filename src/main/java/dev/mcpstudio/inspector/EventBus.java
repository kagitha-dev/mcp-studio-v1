package dev.mcpstudio.inspector;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

import org.springframework.stereotype.Component;

/**
 * In memory event stream shared by inspector sessions and builds. The WebSocket handler forwards
 * every event to the browser; the history lets a reloaded page catch up.
 */
@Component
public class EventBus {

    private static final int HISTORY = 5000;

    private final List<Consumer<Map<String, Object>>> listeners = new CopyOnWriteArrayList<>();
    private final Map<String, Deque<Map<String, Object>>> history = new ConcurrentHashMap<>();
    private final AtomicLong seq = new AtomicLong();

    public Map<String, Object> publish(String channel, String kind, Map<String, Object> fields) {
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("seq", seq.incrementAndGet());
        e.put("ts", System.currentTimeMillis());
        e.put("channel", channel);
        e.put("kind", kind);
        if (fields != null) {
            e.putAll(fields);
        }
        Deque<Map<String, Object>> h = history.computeIfAbsent(channel, k -> new ArrayDeque<>());
        synchronized (h) {
            h.addLast(e);
            while (h.size() > HISTORY) {
                h.removeFirst();
            }
        }
        for (Consumer<Map<String, Object>> l : listeners) {
            try {
                l.accept(e);
            }
            catch (RuntimeException ignored) {
                // a broken listener must not stop the others
            }
        }
        return e;
    }

    public List<Map<String, Object>> history(String channel) {
        Deque<Map<String, Object>> h = history.get(channel);
        if (h == null) {
            return List.of();
        }
        synchronized (h) {
            return new ArrayList<>(h);
        }
    }

    public void clear(String channel) {
        history.remove(channel);
    }

    public Runnable subscribe(Consumer<Map<String, Object>> listener) {
        listeners.add(listener);
        return () -> listeners.remove(listener);
    }
}
