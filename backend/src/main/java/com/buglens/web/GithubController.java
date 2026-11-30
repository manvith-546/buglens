package com.buglens.web;

import java.util.List;

import com.buglens.dto.GithubDtos.RepoDetail;
import com.buglens.dto.GithubDtos.RepoSummary;
import com.buglens.dto.GithubDtos.TrackRepoRequest;
import com.buglens.security.AppUserDetails;
import com.buglens.service.GithubService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/github/repos")
public class GithubController {

    private final GithubService github;

    public GithubController(GithubService github) {
        this.github = github;
    }

    @GetMapping
    public List<RepoSummary> list(@AuthenticationPrincipal AppUserDetails user) {
        return github.list(user.getId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public RepoDetail track(@AuthenticationPrincipal AppUserDetails user, @Valid @RequestBody TrackRepoRequest req) {
        return github.track(user.getId(), req.repo());
    }

    @GetMapping("/{id}")
    public RepoDetail get(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return github.get(user.getId(), id);
    }

    @PostMapping("/{id}/sync")
    public RepoDetail sync(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return github.sync(user.getId(), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        github.delete(user.getId(), id);
    }
}
