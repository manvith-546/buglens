package com.buglens.github;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.buglens.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

/** Thin wrapper over the GitHub REST API v3. */
@Component
public class GithubClient {

    private static final Pattern REPO = Pattern.compile(
            "^(?:(?:https?://)?(?:www\\.)?github\\.com/)?([\\w.-]+)/([\\w.-]+?)(?:\\.git)?(?:/.*)?$");
    private static final long MAX_ZIP_BYTES = 100L * 1024 * 1024;

    public record RepoRef(String owner, String name) {
        public String fullName() {
            return owner + "/" + name;
        }
    }

    private final RestClient rest;

    public GithubClient(@Qualifier("githubRestClient") RestClient rest) {
        this.rest = rest;
    }

    /** Accepts "owner/name", "github.com/owner/name" or a full URL (with or without .git). */
    public static RepoRef parse(String input) {
        String trimmed = input == null ? "" : input.trim().replaceAll("/+$", "");
        Matcher m = REPO.matcher(trimmed);
        if (!m.matches()) {
            throw ApiException.badRequest("Use the form owner/name or https://github.com/owner/name");
        }
        return new RepoRef(m.group(1), m.group(2));
    }

    public JsonNode repo(RepoRef ref) {
        return get("/repos/{o}/{r}", ref, ref.owner(), ref.name());
    }

    public JsonNode commits(RepoRef ref, Instant since, int perPage) {
        if (since == null) {
            return get("/repos/{o}/{r}/commits?per_page={n}", ref, ref.owner(), ref.name(), perPage);
        }
        return get("/repos/{o}/{r}/commits?per_page={n}&since={s}", ref, ref.owner(), ref.name(), perPage,
                since.toString());
    }

    public JsonNode openPulls(RepoRef ref) {
        return get("/repos/{o}/{r}/pulls?state=open&per_page=15", ref, ref.owner(), ref.name());
    }

    public JsonNode openIssues(RepoRef ref) {
        return get("/repos/{o}/{r}/issues?state=open&per_page=30", ref, ref.owner(), ref.name());
    }

    public JsonNode languages(RepoRef ref) {
        return get("/repos/{o}/{r}/languages", ref, ref.owner(), ref.name());
    }

    public JsonNode contributors(RepoRef ref) {
        try {
            return get("/repos/{o}/{r}/contributors?per_page=12", ref, ref.owner(), ref.name());
        } catch (ApiException e) {
            return JsonNodeFactory.instance.arrayNode(); // very large repos can refuse this list
        }
    }

    public JsonNode rateLimit() {
        try {
            return rest.get().uri("/rate_limit").retrieve().body(JsonNode.class);
        } catch (Exception e) {
            return null;
        }
    }

    /** Downloads the repository as a zip to a temp file. Branch may be null for the default branch. */
    public Path downloadZip(RepoRef ref, String branch) {
        try {
            Path tmp = Files.createTempFile("buglens-github-", ".zip");
            RestClient.RequestHeadersSpec<?> spec = (branch == null || branch.isBlank())
                    ? rest.get().uri("/repos/{o}/{r}/zipball", ref.owner(), ref.name())
                    : rest.get().uri("/repos/{o}/{r}/zipball/{b}", ref.owner(), ref.name(), branch.trim());
            return spec.exchange((request, response) -> {
                if (response.getStatusCode().isError()) {
                    Files.deleteIfExists(tmp);
                    throw statusError(response.getStatusCode().value(), ref);
                }
                try (InputStream in = response.getBody()) {
                    Files.copy(in, tmp, StandardCopyOption.REPLACE_EXISTING);
                }
                if (Files.size(tmp) > MAX_ZIP_BYTES) {
                    Files.deleteIfExists(tmp);
                    throw ApiException.badRequest("The repository archive is larger than 100 MB.");
                }
                return tmp;
            });
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Could not download " + ref.fullName() + " from GitHub.");
        } catch (ResourceAccessException e) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "GitHub is not reachable. Check your internet connection.");
        }
    }

    private JsonNode get(String uri, RepoRef ref, Object... vars) {
        try {
            JsonNode body = rest.get().uri(uri, vars).retrieve().body(JsonNode.class);
            return body == null ? JsonNodeFactory.instance.nullNode() : body;
        } catch (RestClientResponseException e) {
            throw statusError(e.getStatusCode().value(), ref);
        } catch (ResourceAccessException e) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "GitHub is not reachable. Check your internet connection.");
        }
    }

    private static ApiException statusError(int status, RepoRef ref) {
        return switch (status) {
            case 404 -> new ApiException(HttpStatus.NOT_FOUND,
                    "Repository " + ref.fullName() + " was not found. For private repositories, set GITHUB_TOKEN.");
            case 401 -> new ApiException(HttpStatus.BAD_GATEWAY, "GITHUB_TOKEN was rejected by GitHub. Create a new token.");
            case 403, 429 -> new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                    "GitHub's rate limit was reached. Set GITHUB_TOKEN to raise it to 5,000 requests per hour.");
            default -> new ApiException(HttpStatus.BAD_GATEWAY, "GitHub returned an error (" + status + ").");
        };
    }
}
