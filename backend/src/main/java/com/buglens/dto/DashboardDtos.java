package com.buglens.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import com.buglens.domain.Activity;
import com.buglens.dto.GithubDtos.RepoSummary;
import com.buglens.dto.ProjectDtos.ProjectSummary;

public final class DashboardDtos {

    private DashboardDtos() {
    }

    public record Stats(long projects, long files, long linesOfCode, long openIssues, Double avgQuality,
                        long reviews, long testsGenerated, long docsGenerated, long errorsExplained,
                        long fixes, long chats, long trackedRepos) {
    }

    public record ActivityDto(Long id, String type, String message, Long projectId, Long repoId, Instant createdAt) {
        public static ActivityDto from(Activity a) {
            return new ActivityDto(a.getId(), a.getType(), a.getMessage(), a.getProjectId(), a.getRepoId(),
                    a.getCreatedAt());
        }
    }

    public record Dashboard(Stats stats, Map<String, Long> severity, List<ProjectSummary> recentProjects,
                            List<RepoSummary> repos, List<ActivityDto> activity) {
    }
}
