package com.buglens.service;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import com.buglens.ai.AiClient;
import com.buglens.ai.AiClient.AnalyzePayload;
import com.buglens.ai.AiClient.FixPayload;
import com.buglens.ai.AiClient.IssuePayload;
import com.buglens.ai.AiClient.SourceFile;
import com.buglens.domain.AiResult;
import com.buglens.domain.CodeIssue;
import com.buglens.domain.Project;
import com.buglens.domain.ProjectFile;
import com.buglens.dto.AiDtos.FixRequest;
import com.buglens.dto.ProjectDtos.FileContent;
import com.buglens.exception.ApiException;
import com.buglens.repository.CodeIssueRepository;
import com.buglens.repository.ProjectFileRepository;
import com.buglens.repository.ProjectRepository;
import com.buglens.util.Languages;
import com.buglens.util.NotebookConverter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * "Fix it": asks the AI service for corrected code, and lets the user apply it to the project's copy
 * of the file (with a backup so it can be undone). After every change the file is re-analyzed so the
 * findings stay accurate.
 */
@Service
public class FixService {

    private static final Logger log = LoggerFactory.getLogger(FixService.class);

    public record ApplyResult(FileContent file, boolean canUndo, int findingsBefore, int findingsAfter) {
    }

    private final ProjectService projectService;
    private final ProjectRepository projects;
    private final ProjectFileRepository files;
    private final CodeIssueRepository issues;
    private final StorageService storage;
    private final AiClient ai;
    private final ReportMapper mapper;
    private final HistoryService history;
    private final ActivityService activity;
    private final TransactionTemplate tx;

    public FixService(ProjectService projectService, ProjectRepository projects, ProjectFileRepository files,
                      CodeIssueRepository issues, StorageService storage, AiClient ai, ReportMapper mapper,
                      HistoryService history, ActivityService activity, TransactionTemplate tx) {
        this.projectService = projectService;
        this.projects = projects;
        this.files = files;
        this.issues = issues;
        this.storage = storage;
        this.ai = ai;
        this.mapper = mapper;
        this.history = history;
        this.activity = activity;
        this.tx = tx;
    }

    public JsonNode fix(Long userId, Long projectId, FixRequest req) {
        Project p = projectService.owned(userId, projectId);
        String content = projectService.readFile(p, req.path());
        List<IssuePayload> focus = new ArrayList<>();
        if (req.issueIds() != null && !req.issueIds().isEmpty()) {
            for (CodeIssue i : issues.findAllById(req.issueIds())) {
                if (i.getProject().getId().equals(projectId) && i.getPath().equals(req.path())) {
                    focus.add(new IssuePayload(i.getPath(), i.getLine(), i.getEndLine(), i.getSeverity(), i.getCategory(),
                            i.getRule(), i.getTitle(), i.getMessage(), i.getSuggestion(), i.getSource()));
                }
            }
        }
        JsonNode res = ai.fix(new FixPayload(req.path(), Languages.detect(req.path()), content, p.getName(), focus,
                req.instruction()));
        ObjectNode out = res.deepCopy();
        out.put("notebook", NotebookConverter.isNotebook(req.path()));
        out.put("canApply", !NotebookConverter.isNotebook(req.path()));
        tx.executeWithoutResult(status -> {
            Project project = projects.findById(projectId).orElseThrow(() -> ApiException.notFound("Project"));
            AiResult saved = history.record(userId, project, AiResult.Type.FIX, req.path(), null, res);
            out.put("historyId", saved.getId());
            activity.record(userId, "FIX", "Prepared " + res.path("changes").size() + " fix(es) for " + fileName(req.path()),
                    projectId, null);
        });
        return out;
    }

    public ApplyResult apply(Long userId, Long projectId, String path, String content) {
        Project p = projectService.owned(userId, projectId);
        if (NotebookConverter.isNotebook(path)) {
            throw ApiException.badRequest("Notebooks cannot be changed in place. Download the fixed script instead.");
        }
        projectService.readFile(p, path); // confirms the file belongs to the project
        int before = (int) issues.findByProjectIdAndPathOrderByLineAsc(projectId, path).size();
        storage.write(projectId, p.getStoragePath(), path, content);
        int after = refresh(userId, p, path, content, "Applied a fix to " + fileName(path));
        return new ApplyResult(projectService.file(userId, projectId, path), true, before, after);
    }

    public ApplyResult undo(Long userId, Long projectId, String path) {
        Project p = projectService.owned(userId, projectId);
        int before = (int) issues.findByProjectIdAndPathOrderByLineAsc(projectId, path).size();
        if (!storage.revert(projectId, p.getStoragePath(), path)) {
            throw ApiException.badRequest("There is no earlier version of " + fileName(path) + " to restore.");
        }
        String content = storage.read(p.getStoragePath(), path);
        int after = refresh(userId, p, path, content, "Undid the last change to " + fileName(path));
        return new ApplyResult(projectService.file(userId, projectId, path), storage.hasBackup(projectId, path),
                before, after);
    }

    /** Re-analyzes one file and replaces its findings; returns the new number of findings. */
    private int refresh(Long userId, Project detached, String path, String content, String message) {
        JsonNode analysis = null;
        try {
            analysis = ai.analyze(new AnalyzePayload(detached.getName(),
                    List.of(new SourceFile(path, Languages.detect(path), content)), false));
        } catch (ApiException e) {
            log.warn("Re-analysis after change failed: {}", e.getMessage());
        }
        JsonNode result = analysis;
        Integer count = tx.execute(status -> {
            Project project = projects.findById(detached.getId()).orElseThrow(() -> ApiException.notFound("Project"));
            ProjectFile pf = files.findByProjectIdAndPath(project.getId(), path)
                    .orElseThrow(() -> ApiException.notFound("File " + path));
            int lines = StorageService.countLines(content.getBytes(StandardCharsets.UTF_8));
            project.setTotalLines(Math.max(0, project.getTotalLines() + lines - pf.getLines()));
            pf.setLines(lines);
            pf.setSizeBytes(content.getBytes(StandardCharsets.UTF_8).length);
            issues.deleteByProjectIdAndPathAndSource(project.getId(), path, "ai");
            if (result != null) {
                issues.deleteByProjectIdAndPathAndSource(project.getId(), path, "static");
                List<CodeIssue> fresh = new ArrayList<>();
                for (JsonNode i : result.path("issues")) {
                    fresh.add(mapper.toIssue(project, i, "static"));
                }
                issues.saveAll(fresh);
            }
            project.setIssueCount((int) issues.countByProjectId(project.getId()));
            activity.record(userId, "FIX", message, project.getId(), null);
            return issues.findByProjectIdAndPathOrderByLineAsc(project.getId(), path).size();
        });
        return count == null ? 0 : count;
    }

    private static String fileName(String path) {
        return path.substring(path.lastIndexOf('/') + 1);
    }
}
