package com.buglens.dto;

import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;

public final class GithubDtos {

    private GithubDtos() {
    }

    public record TrackRepoRequest(@NotBlank(message = "Enter a repository such as owner/name or a GitHub URL") String repo) {
    }

    public record RepoSummary(
            Long id, String fullName, String htmlUrl, String description, String defaultBranch,
            int stars, int forks, int watchers, int openIssues, int openPulls, String language,
            List<String> topics, Instant pushedAt, Instant lastSyncedAt, List<Integer> weeklyCommits) {
    }

    public record RepoDetail(RepoSummary repo, JsonNode commits, JsonNode pulls, JsonNode issues,
                             JsonNode languages, JsonNode contributors) {
    }
}
