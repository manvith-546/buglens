package com.buglens.ai;

import java.util.List;

import com.buglens.config.AppProperties;
import com.buglens.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

/** HTTP client for the Python AI service (FastAPI). Payloads use camelCase JSON. */
@Component
public class AiClient {

    private static final Logger log = LoggerFactory.getLogger(AiClient.class);

    // ---------------------------------------------------------------- payloads sent to the AI service
    public record SourceFile(String path, String language, String content) {
    }

    public record AnalyzePayload(String projectName, List<SourceFile> files, boolean useLlmSummary) {
    }

    public record FilePayload(String path, String language, String content, String projectName, String framework) {
    }

    public record DocsPayload(String scope, String projectName, String path, String language, String content,
                              List<SourceFile> files, List<String> tree) {
    }

    public record ChatMessage(String role, String content) {
    }

    public record ChatPayload(String projectName, List<ChatMessage> messages, List<SourceFile> contextFiles,
                              List<String> tree, String activePath) {
    }

    public record ExplainPayload(String error, String code, String language) {
    }

    public record IssuePayload(String path, int line, Integer endLine, String severity, String category, String rule,
                               String title, String message, String suggestion, String source) {
    }

    public record FixPayload(String path, String language, String content, String projectName,
                             List<IssuePayload> issues, String instruction) {
    }

    // ---------------------------------------------------------------- client
    private final RestClient rest;
    private final String baseUrl;

    public AiClient(@Qualifier("aiRestClient") RestClient rest, AppProperties props) {
        this.rest = rest;
        this.baseUrl = props.ai().baseUrl();
    }

    public JsonNode analyze(AnalyzePayload payload) {
        return post("/analyze", payload);
    }

    public JsonNode bugs(FilePayload payload) {
        return post("/bugs", payload);
    }

    public JsonNode review(FilePayload payload) {
        return post("/review", payload);
    }

    public JsonNode tests(FilePayload payload) {
        return post("/tests", payload);
    }

    public JsonNode docs(DocsPayload payload) {
        return post("/generate-docs", payload);
    }

    public JsonNode explainError(ExplainPayload payload) {
        return post("/explain-error", payload);
    }

    public JsonNode chat(ChatPayload payload) {
        return post("/chat", payload);
    }

    public JsonNode fix(FixPayload payload) {
        return post("/fix", payload);
    }

    /** Returns the AI service health document, or {@code null} when it is not reachable. */
    public JsonNode healthOrNull() {
        try {
            return rest.get().uri("/health").retrieve().body(JsonNode.class);
        } catch (Exception e) {
            return null;
        }
    }

    public String baseUrl() {
        return baseUrl;
    }

    private JsonNode post(String path, Object body) {
        try {
            JsonNode result = rest.post()
                    .uri(path)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(JsonNode.class);
            if (result == null) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "The AI service returned an empty response.");
            }
            return result;
        } catch (ResourceAccessException e) {
            log.warn("AI service unreachable at {}: {}", baseUrl, e.getMessage());
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    "The AI service is not reachable at " + baseUrl
                            + ". Start it with: cd ai-service && uvicorn app.main:app --port 8000");
        } catch (RestClientResponseException e) {
            log.warn("AI service error {} on {}: {}", e.getStatusCode(), path, e.getResponseBodyAsString());
            throw new ApiException(HttpStatus.BAD_GATEWAY,
                    "The AI service could not process the request (" + e.getStatusCode().value() + ").");
        }
    }
}
