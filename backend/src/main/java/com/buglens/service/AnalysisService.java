package com.buglens.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.buglens.ai.AiClient;
import com.buglens.ai.AiClient.AnalyzePayload;
import com.buglens.ai.AiClient.SourceFile;
import com.buglens.config.AppProperties;
import com.buglens.domain.AnalysisReport;
import com.buglens.domain.CodeIssue;
import com.buglens.domain.Project;
import com.buglens.dto.ProjectDtos.ReportDto;
import com.buglens.exception.ApiException;
import com.buglens.repository.AnalysisReportRepository;
import com.buglens.repository.CodeIssueRepository;
import com.buglens.repository.ProjectRepository;
import com.buglens.util.JsonSupport;
import com.buglens.domain.AiResult;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Runs a full-project analysis: sends sources to the AI service, then stores the report
 * and replaces the project's static findings. The slow HTTP call happens outside any transaction.
 */
@Service
public class AnalysisService {

    private final ProjectService projectService;
    private final ProjectRepository projects;
    private final AnalysisReportRepository reports;
    private final CodeIssueRepository issues;
    private final AiClient ai;
    private final ReportMapper mapper;
    private final ActivityService activity;
    private final TransactionTemplate tx;
    private final AppProperties props;
    private final HistoryService history;

    public AnalysisService(ProjectService projectService, ProjectRepository projects, AnalysisReportRepository reports,
                           CodeIssueRepository issues, AiClient ai, ReportMapper mapper, ActivityService activity,
                           TransactionTemplate tx, AppProperties props, HistoryService history) {
        this.projectService = projectService;
        this.projects = projects;
        this.reports = reports;
        this.issues = issues;
        this.ai = ai;
        this.mapper = mapper;
        this.activity = activity;
        this.tx = tx;
        this.props = props;
        this.history = history;
    }

    public ReportDto analyze(Long userId, Long projectId) {
        Project detached = projectService.owned(userId, projectId);
        List<SourceFile> sources = projectService.loadSources(detached, props.storage().maxAnalysisFileBytes());
        if (sources.isEmpty()) {
            throw ApiException.badRequest("This project has no readable source files to analyze.");
        }
        JsonNode result = ai.analyze(new AnalyzePayload(detached.getName(), sources, true));

        return tx.execute(status -> {
            Project project = projects.findById(projectId).orElseThrow(() -> ApiException.notFound("Project"));
            issues.deleteByProjectIdAndSource(projectId, "static");
            List<CodeIssue> found = new ArrayList<>();
            for (JsonNode i : result.path("issues")) {
                found.add(mapper.toIssue(project, i, "static"));
            }
            issues.saveAll(found);

            AnalysisReport report = new AnalysisReport(project);
            report.setQualityScore(result.path("qualityScore").asDouble());
            report.setGrade(result.path("grade").asText("—"));
            report.setSummary(JsonSupport.truncate(result.path("summary").asText(""), 8000));
            report.setProvider(result.path("provider").asText(""));
            report.setIssueCount(found.size());
            report.setMetricsJson(result.path("metrics").toString());
            report.setLanguagesJson(result.path("languages").toString());
            report.setHotspotsJson(result.path("hotspots").toString());
            report.setSeverityJson(result.path("severityCounts").toString());
            report.setCategoryJson(result.path("categoryCounts").toString());
            report.setBreakdownJson(result.path("scoreBreakdown").toString());
            reports.save(report);

            project.setQualityScore(report.getQualityScore());
            project.setGrade(report.getGrade());
            project.setIssueCount((int) issues.countByProjectId(projectId));
            project.setLastAnalyzedAt(Instant.now());

            ObjectNode entry = JsonNodeFactory.instance.objectNode();
            entry.put("reportId", report.getId());
            entry.put("qualityScore", report.getQualityScore());
            entry.put("grade", report.getGrade());
            entry.put("issueCount", found.size());
            entry.put("summary", report.getSummary());
            entry.put("provider", report.getProvider());
            entry.set("severityCounts", result.path("severityCounts"));
            entry.set("metrics", result.path("metrics"));
            history.record(userId, project, AiResult.Type.ANALYSIS, null, null, entry);

            activity.record(userId, "ANALYSIS", String.format("Analyzed %s: %.0f/100 (%s), %d findings",
                    project.getName(), report.getQualityScore(), report.getGrade(), found.size()), projectId, null);
            return mapper.toDto(report);
        });
    }

    @Transactional(readOnly = true)
    public ReportDto latest(Long userId, Long projectId) {
        projectService.owned(userId, projectId);
        return reports.findFirstByProjectIdOrderByCreatedAtDesc(projectId)
                .map(mapper::toDto)
                .orElseThrow(() -> ApiException.notFound("Analysis report"));
    }
}
