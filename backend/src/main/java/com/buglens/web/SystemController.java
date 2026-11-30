package com.buglens.web;

import java.util.LinkedHashMap;
import java.util.Map;

import com.buglens.ai.AiClient;
import com.buglens.config.AppProperties;
import com.buglens.github.GithubClient;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Health of the backend, the AI service and the GitHub connection — shown on the Settings page. */
@RestController
public class SystemController {

    private final AiClient ai;
    private final GithubClient github;
    private final AppProperties props;

    public SystemController(AiClient ai, GithubClient github, AppProperties props) {
        this.ai = ai;
        this.github = github;
        this.props = props;
    }

    @GetMapping("/api/system/status")
    public Map<String, Object> status() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("backend", Map.of("status", "ok", "version", "1.1.0"));

        JsonNode health = ai.healthOrNull();
        Map<String, Object> aiStatus = new LinkedHashMap<>();
        aiStatus.put("url", ai.baseUrl());
        if (health == null) {
            aiStatus.put("status", "down");
            aiStatus.put("llmEnabled", false);
            aiStatus.put("label", "Not reachable");
        } else {
            aiStatus.put("status", "ok");
            aiStatus.put("llmEnabled", health.path("llmEnabled").asBoolean(false));
            aiStatus.put("provider", health.path("provider").asText(""));
            aiStatus.put("model", health.path("model").asText(""));
            aiStatus.put("label", health.path("label").asText(""));
        }
        body.put("ai", aiStatus);

        Map<String, Object> gh = new LinkedHashMap<>();
        gh.put("tokenConfigured", props.github().hasToken());
        JsonNode rate = github.rateLimit();
        if (rate != null) {
            gh.put("rateLimit", rate.path("rate").path("limit").asInt());
            gh.put("rateRemaining", rate.path("rate").path("remaining").asInt());
        }
        body.put("github", gh);
        return body;
    }
}
