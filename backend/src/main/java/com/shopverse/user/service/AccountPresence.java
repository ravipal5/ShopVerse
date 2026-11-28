package com.shopverse.user.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Component
public class AccountPresence {
    private static final Duration ACTIVE_WINDOW = Duration.ofMinutes(2);
    private final Map<String, Activity> sessions = new ConcurrentHashMap<>();

    public void mark(String sessionId, Long userId) {
        sessions.put(sessionId, new Activity(userId, Instant.now()));
    }

    public void end(String sessionId) {
        sessions.remove(sessionId);
    }

    public void endAccount(Long userId) {
        sessions.entrySet().removeIf(entry -> entry.getValue().userId().equals(userId));
    }

    public Set<Long> activeAccounts() {
        prune();
        return sessions.values().stream().map(Activity::userId).collect(Collectors.toSet());
    }

    @Scheduled(fixedDelay = 60_000)
    void prune() {
        Instant cutoff = Instant.now().minus(ACTIVE_WINDOW);
        sessions.entrySet().removeIf(entry -> entry.getValue().lastSeen().isBefore(cutoff));
    }

    private record Activity(Long userId, Instant lastSeen) {}
}
