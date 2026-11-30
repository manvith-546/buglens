package com.buglens.service;

import com.buglens.domain.AnalysisReport;
import com.buglens.domain.CodeIssue;
import com.buglens.domain.Project;
import com.buglens.dto.ProjectDtos.ReportDto;
import com.buglens.dto.ProjectDtos.ReportHistoryPoint;
import com.buglens.util.JsonSupport;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.stereotype.Component;

/** Converts between AI-service JSON, entities and API DTOs for analysis data. */
@Component
public class ReportMapper {

    private final JsonSupport json;

    public ReportMapper(JsonSupport json) {
        this.json = json;
    }

    public ReportDto toDto(AnalysisReport r) {
        return new ReportDto(r.getId(), r.getProject().getId(), r.getQualityScore(), r.getGrade(), r.getSummary(),
                r.getProvider(), r.getIssueCount(), json.read(r.getMetricsJson()), json.read(r.getLanguagesJson()),
                json.read(r.getHotspotsJson()), json.read(r.getSeverityJson()), json.read(r.getCategoryJson()),
                json.read(r.getBreakdownJson()), r.getCreatedAt());
    }

    public ReportHistoryPoint toPoint(AnalysisReport r) {
        return new ReportHistoryPoint(r.getId(), r.getQualityScore(), r.getGrade(), r.getIssueCount(), r.getCreatedAt());
    }

    /** Builds an issue entity from the AI service's camelCase issue JSON. */
    public CodeIssue toIssue(Project project, JsonNode i, String source) {
        int line = Math.max(1, i.path("line").asInt(1));
        Integer endLine = i.hasNonNull("endLine") ? i.get("endLine").asInt() : null;
        return new CodeIssue(project,
                JsonSupport.truncate(i.path("path").asText(""), 1024),
                line,
                endLine,
                normalizeSeverity(i.path("severity").asText("medium")),
                JsonSupport.truncate(i.path("category").asText("bug"), 20),
                JsonSupport.truncate(i.path("rule").asText(source.equals("ai") ? "AI" : ""), 20),
                JsonSupport.truncate(i.path("title").asText("Finding"), 300),
                JsonSupport.truncate(i.path("message").asText(""), 4000),
                JsonSupport.truncate(i.path("suggestion").asText(""), 4000),
                source);
    }

    private static String normalizeSeverity(String s) {
        return switch (s == null ? "" : s.toLowerCase()) {
            case "critical", "high", "medium", "low" -> s.toLowerCase();
            default -> "medium";
        };
    }
}
