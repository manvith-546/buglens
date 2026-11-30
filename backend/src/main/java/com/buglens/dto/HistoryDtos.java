package com.buglens.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import com.buglens.domain.AiResult;
import com.fasterxml.jackson.databind.JsonNode;

public final class HistoryDtos {

    private HistoryDtos() {
    }

    /** One row of the History page. */
    public record HistoryItem(Long id, String type, Long projectId, String projectName, String path, String threadId,
                              String title, String summary, String provider, Instant createdAt) {
        public static HistoryItem from(AiResult r) {
            return new HistoryItem(r.getId(), r.getType().name(),
                    r.getProject() == null ? null : r.getProject().getId(), r.getProjectName(), r.getPath(),
                    r.getThreadId(), r.getTitle(), r.getSummary(), r.getProvider(), r.getCreatedAt());
        }
    }

    public record HistoryDetail(HistoryItem item, JsonNode payload) {
    }

    public record HistoryPage(List<HistoryItem> items, int page, int size, long total, boolean hasMore,
                              Map<String, Long> counts) {
    }

    public record ChatThread(String threadId, String title, int messages, Instant lastAt) {
    }

    public record ChatTurn(Long id, String question, JsonNode answer, Instant createdAt) {
    }
}
