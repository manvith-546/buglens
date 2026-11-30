package com.buglens.dto;

import java.time.Instant;
import java.util.List;

import com.buglens.domain.CodeIssue;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;

public final class ProjectDtos {

    private ProjectDtos() {
    }

    public record LanguageShare(String name, long lines) {
    }

    public record ProjectSummary(
            Long id, String name, String description, String source, String repoUrl, String branch,
            int fileCount, long totalLines, String primaryLanguage, List<LanguageShare> languages,
            Double qualityScore, String grade, int issueCount, Instant lastAnalyzedAt,
            Instant createdAt, Instant updatedAt) {
    }

    public record ImportGithubRequest(
            @NotBlank(message = "Enter a repository such as owner/name or a GitHub URL") String repo,
            String branch,
            String name) {
    }

    public record TreeNode(String name, String path, String type, String language, Integer lines, Integer issues,
                           List<TreeNode> children) {
    }

    public record IssueDto(Long id, String path, int line, Integer endLine, String severity, String category,
                           String rule, String title, String message, String suggestion, String source) {
        public static IssueDto from(CodeIssue i) {
            return new IssueDto(i.getId(), i.getPath(), i.getLine(), i.getEndLine(), i.getSeverity(), i.getCategory(),
                    i.getRule(), i.getTitle(), i.getMessage(), i.getSuggestion(), i.getSource());
        }
    }

    public record FileContent(String path, String language, String content, int lines, long size,
                              List<IssueDto> issues, boolean canUndo, boolean notebook) {
    }

    public record ReportDto(
            Long id, Long projectId, double qualityScore, String grade, String summary, String provider,
            int issueCount, JsonNode metrics, JsonNode languages, JsonNode hotspots, JsonNode severityCounts,
            JsonNode categoryCounts, JsonNode scoreBreakdown, Instant createdAt) {
    }

    public record ReportHistoryPoint(Long id, double qualityScore, String grade, int issueCount, Instant createdAt) {
    }

    public record ProjectDetail(ProjectSummary project, ReportDto latestReport, List<ReportHistoryPoint> history) {
    }
}
