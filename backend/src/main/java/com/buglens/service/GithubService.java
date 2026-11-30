package com.buglens.service;

import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import com.buglens.domain.TrackedRepo;
import com.buglens.dto.GithubDtos.RepoDetail;
import com.buglens.dto.GithubDtos.RepoSummary;
import com.buglens.exception.ApiException;
import com.buglens.github.GithubClient;
import com.buglens.github.GithubClient.RepoRef;
import com.buglens.repository.TrackedRepoRepository;
import com.buglens.repository.UserRepository;
import com.buglens.util.JsonSupport;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Tracks GitHub repositories: stats, recent commits, open PRs/issues, languages, contributors. */
@Service
public class GithubService {

    private static final int WEEKS = 12;
    private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

    private final TrackedRepoRepository repos;
    private final UserRepository users;
    private final GithubClient github;
    private final ActivityService activity;
    private final JsonSupport json;

    public GithubService(TrackedRepoRepository repos, UserRepository users, GithubClient github,
                         ActivityService activity, JsonSupport json) {
        this.repos = repos;
        this.users = users;
        this.github = github;
        this.activity = activity;
        this.json = json;
    }

    @Transactional(readOnly = true)
    public List<RepoSummary> list(Long userId) {
        return repos.findByOwnerIdOrderByCreatedAtDesc(userId).stream().map(this::summary).toList();
    }

    @Transactional
    public RepoDetail track(Long userId, String input) {
        RepoRef ref = GithubClient.parse(input);
        if (repos.existsByOwnerIdAndFullNameIgnoreCase(userId, ref.fullName())) {
            throw new ApiException(HttpStatus.CONFLICT, ref.fullName() + " is already on your list.");
        }
        TrackedRepo repo = new TrackedRepo(users.getReferenceById(userId), ref.fullName());
        refresh(repo, ref);
        repos.save(repo);
        activity.record(userId, "REPO_TRACKED", "Started tracking " + repo.getFullName(), null, repo.getId());
        return detail(repo);
    }

    @Transactional(readOnly = true)
    public RepoDetail get(Long userId, Long id) {
        return detail(owned(userId, id));
    }

    @Transactional
    public RepoDetail sync(Long userId, Long id) {
        TrackedRepo repo = owned(userId, id);
        refresh(repo, GithubClient.parse(repo.getFullName()));
        activity.record(userId, "REPO_SYNCED", "Synced " + repo.getFullName(), null, repo.getId());
        return detail(repo);
    }

    @Transactional
    public void delete(Long userId, Long id) {
        TrackedRepo repo = owned(userId, id);
        repos.delete(repo);
        activity.record(userId, "REPO_REMOVED", "Stopped tracking " + repo.getFullName(), null, null);
    }

    // ------------------------------------------------------------------ mapping

    public RepoSummary summary(TrackedRepo r) {
        JsonNode snapshot = json.read(r.getSnapshotJson());
        List<Integer> weekly = new ArrayList<>();
        snapshot.path("weeklyCommits").forEach(n -> weekly.add(n.asInt()));
        List<String> topics = r.getTopics() == null || r.getTopics().isBlank()
                ? List.of() : Arrays.asList(r.getTopics().split(","));
        return new RepoSummary(r.getId(), r.getFullName(), r.getHtmlUrl(), r.getDescription(), r.getDefaultBranch(),
                r.getStars(), r.getForks(), r.getWatchers(), r.getOpenIssues(), r.getOpenPulls(), r.getLanguage(),
                topics, r.getPushedAt(), r.getLastSyncedAt(), weekly);
    }

    private RepoDetail detail(TrackedRepo r) {
        JsonNode s = json.read(r.getSnapshotJson());
        return new RepoDetail(summary(r), s.path("commits"), s.path("pulls"), s.path("issues"), s.path("languages"),
                s.path("contributors"));
    }

    private TrackedRepo owned(Long userId, Long id) {
        return repos.findByIdAndOwnerId(id, userId).orElseThrow(() -> ApiException.notFound("Repository"));
    }

    // ------------------------------------------------------------------ GitHub snapshot

    private void refresh(TrackedRepo repo, RepoRef ref) {
        Instant now = Instant.now();
        JsonNode info = github.repo(ref);
        repo.setFullName(info.path("full_name").asText(ref.fullName()));
        repo.setHtmlUrl(info.path("html_url").asText(null));
        repo.setDescription(JsonSupport.truncate(info.path("description").asText(null), 1000));
        repo.setDefaultBranch(info.path("default_branch").asText(null));
        repo.setStars(info.path("stargazers_count").asInt());
        repo.setForks(info.path("forks_count").asInt());
        repo.setWatchers(info.path("subscribers_count").asInt(info.path("watchers_count").asInt()));
        repo.setLanguage(info.path("language").asText(null));
        List<String> topics = new ArrayList<>();
        info.path("topics").forEach(t -> topics.add(t.asText()));
        repo.setTopics(JsonSupport.truncate(String.join(",", topics), 1000));
        repo.setPushedAt(parseInstant(info.path("pushed_at").asText(null)));

        Instant since = now.minus(Duration.ofDays(WEEKS * 7L));
        JsonNode recent = github.commits(ref, since, 100);
        int[] weekly = new int[WEEKS];
        for (JsonNode c : recent) {
            Instant date = parseInstant(c.path("commit").path("author").path("date").asText(null));
            if (date != null && date.isAfter(since)) {
                int weeksAgo = (int) (Duration.between(date, now).toDays() / 7);
                int idx = WEEKS - 1 - weeksAgo;
                if (idx >= 0 && idx < WEEKS) {
                    weekly[idx]++;
                }
            }
        }
        if (!recent.isArray() || recent.isEmpty()) {
            recent = github.commits(ref, null, 20);
        }

        ArrayNode commits = NODES.arrayNode();
        int count = 0;
        for (JsonNode c : recent) {
            if (count++ >= 20) {
                break;
            }
            String message = c.path("commit").path("message").asText("");
            int newline = message.indexOf('\n');
            ObjectNode o = commits.addObject();
            o.put("sha", c.path("sha").asText("").substring(0, Math.min(7, c.path("sha").asText("").length())));
            o.put("message", newline > 0 ? message.substring(0, newline) : message);
            o.put("author", c.path("commit").path("author").path("name").asText(""));
            o.put("login", c.path("author").path("login").asText(null));
            o.put("avatarUrl", c.path("author").path("avatar_url").asText(null));
            o.put("date", c.path("commit").path("author").path("date").asText(null));
            o.put("url", c.path("html_url").asText(null));
        }

        ArrayNode pulls = NODES.arrayNode();
        for (JsonNode pr : github.openPulls(ref)) {
            ObjectNode o = pulls.addObject();
            o.put("number", pr.path("number").asInt());
            o.put("title", pr.path("title").asText(""));
            o.put("author", pr.path("user").path("login").asText(""));
            o.put("avatarUrl", pr.path("user").path("avatar_url").asText(null));
            o.put("createdAt", pr.path("created_at").asText(null));
            o.put("draft", pr.path("draft").asBoolean(false));
            o.put("url", pr.path("html_url").asText(null));
        }

        ArrayNode issuesNode = NODES.arrayNode();
        for (JsonNode is : github.openIssues(ref)) {
            if (is.has("pull_request")) {
                continue; // the issues endpoint also returns pull requests
            }
            ObjectNode o = issuesNode.addObject();
            o.put("number", is.path("number").asInt());
            o.put("title", is.path("title").asText(""));
            o.put("author", is.path("user").path("login").asText(""));
            o.put("createdAt", is.path("created_at").asText(null));
            o.put("comments", is.path("comments").asInt());
            o.put("url", is.path("html_url").asText(null));
            ArrayNode labels = o.putArray("labels");
            is.path("labels").forEach(l -> labels.addObject()
                    .put("name", l.path("name").asText(""))
                    .put("color", l.path("color").asText("888888")));
        }

        ArrayNode contributors = NODES.arrayNode();
        for (JsonNode c : github.contributors(ref)) {
            contributors.addObject()
                    .put("login", c.path("login").asText(""))
                    .put("avatarUrl", c.path("avatar_url").asText(null))
                    .put("contributions", c.path("contributions").asInt())
                    .put("url", c.path("html_url").asText(null));
        }

        repo.setOpenPulls(pulls.size());
        repo.setOpenIssues(Math.max(0, info.path("open_issues_count").asInt() - pulls.size()));

        ObjectNode snapshot = NODES.objectNode();
        snapshot.set("commits", commits);
        snapshot.set("pulls", pulls);
        snapshot.set("issues", issuesNode);
        snapshot.set("languages", github.languages(ref));
        snapshot.set("contributors", contributors);
        ArrayNode weeklyNode = snapshot.putArray("weeklyCommits");
        for (int w : weekly) {
            weeklyNode.add(w);
        }
        repo.setSnapshotJson(snapshot.toString());
        repo.setLastSyncedAt(now);
    }

    private static Instant parseInstant(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value);
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
