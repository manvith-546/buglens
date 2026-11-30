package com.buglens.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.buglens.domain.AiResult;
import com.buglens.dto.DashboardDtos.Dashboard;
import com.buglens.dto.DashboardDtos.Stats;
import com.buglens.dto.ProjectDtos.ProjectSummary;
import com.buglens.repository.AiResultRepository;
import com.buglens.repository.CodeIssueRepository;
import com.buglens.repository.ProjectRepository;
import com.buglens.repository.TrackedRepoRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DashboardService {

    private final ProjectRepository projects;
    private final CodeIssueRepository issues;
    private final AiResultRepository results;
    private final TrackedRepoRepository repos;
    private final ProjectService projectService;
    private final GithubService githubService;
    private final ActivityService activity;

    public DashboardService(ProjectRepository projects, CodeIssueRepository issues, AiResultRepository results,
                            TrackedRepoRepository repos, ProjectService projectService, GithubService githubService,
                            ActivityService activity) {
        this.projects = projects;
        this.issues = issues;
        this.results = results;
        this.repos = repos;
        this.projectService = projectService;
        this.githubService = githubService;
        this.activity = activity;
    }

    @Transactional(readOnly = true)
    public Dashboard build(Long userId) {
        Double avg = projects.averageQuality(userId);
        Stats stats = new Stats(
                projects.countByOwnerId(userId),
                projects.sumFiles(userId),
                projects.sumLines(userId),
                issues.countForOwner(userId),
                avg == null ? null : Math.round(avg * 10.0) / 10.0,
                results.countByUserIdAndType(userId, AiResult.Type.REVIEW),
                results.countByUserIdAndType(userId, AiResult.Type.TESTS),
                results.countByUserIdAndType(userId, AiResult.Type.DOCS),
                results.countByUserIdAndType(userId, AiResult.Type.EXPLAIN_ERROR),
                results.countByUserIdAndType(userId, AiResult.Type.FIX),
                results.countByUserIdAndType(userId, AiResult.Type.CHAT),
                repos.countByOwnerId(userId));

        Map<String, Long> severity = new LinkedHashMap<>();
        for (String s : List.of("critical", "high", "medium", "low")) {
            severity.put(s, 0L);
        }
        for (Object[] row : issues.countBySeverityForOwner(userId)) {
            severity.put((String) row[0], ((Number) row[1]).longValue());
        }

        List<ProjectSummary> recent = projectService.list(userId).stream().limit(6).toList();
        var trackedRepos = githubService.list(userId).stream().limit(4).toList();
        return new Dashboard(stats, severity, recent, trackedRepos, activity.recent(userId));
    }
}
