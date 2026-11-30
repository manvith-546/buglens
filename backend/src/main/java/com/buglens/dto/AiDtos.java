package com.buglens.dto;

import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class AiDtos {

    private AiDtos() {
    }

    /** Request for file-level actions: bugs, review, tests, file docs. */
    public record FileActionRequest(@NotBlank(message = "Choose a file") String path, String framework) {
    }

    /** scope = "file" (needs path) or "project". */
    public record DocsRequest(String scope, String path) {
        public boolean projectScope() {
            return "project".equalsIgnoreCase(scope);
        }
    }

    public record ChatMessage(@NotBlank String role, @NotBlank @Size(max = 20000) String content) {
    }

    public record ChatRequest(@NotEmpty @Valid List<ChatMessage> messages, String activePath, String threadId) {
    }

    /** Fix a whole file, or only the findings whose ids are given. */
    public record FixRequest(@NotBlank(message = "Choose a file") String path, List<Long> issueIds,
                             @Size(max = 2000) String instruction) {
    }

    /** Save corrected code into the project's copy of the file. */
    public record ApplyRequest(@NotBlank String path, @NotNull String content) {
    }

    public record RevertRequest(@NotBlank String path) {
    }

    public record ExplainErrorRequest(
            @NotBlank(message = "Paste the error message or stack trace") @Size(max = 30000) String error,
            @Size(max = 30000) String code,
            String language) {
    }

    public record AiResultDto(Long id, String type, Long projectId, String path, String provider, JsonNode payload,
                              Instant createdAt) {
    }
}
