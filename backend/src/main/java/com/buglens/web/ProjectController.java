package com.buglens.web;

import java.util.List;

import com.buglens.dto.ProjectDtos.FileContent;
import com.buglens.dto.ProjectDtos.ImportGithubRequest;
import com.buglens.dto.ProjectDtos.IssueDto;
import com.buglens.dto.ProjectDtos.ProjectDetail;
import com.buglens.dto.ProjectDtos.ProjectSummary;
import com.buglens.dto.ProjectDtos.ReportDto;
import com.buglens.dto.ProjectDtos.TreeNode;
import com.buglens.security.AppUserDetails;
import com.buglens.service.AnalysisService;
import com.buglens.service.ProjectService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectService projects;
    private final AnalysisService analysis;

    public ProjectController(ProjectService projects, AnalysisService analysis) {
        this.projects = projects;
        this.analysis = analysis;
    }

    @GetMapping
    public List<ProjectSummary> list(@AuthenticationPrincipal AppUserDetails user) {
        return projects.list(user.getId());
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectSummary upload(@AuthenticationPrincipal AppUserDetails user,
                                 @RequestPart("file") MultipartFile file,
                                 @RequestParam(value = "name", required = false) String name,
                                 @RequestParam(value = "description", required = false) String description) {
        return projects.createFromUpload(user.getId(), file, name, description);
    }

    @PostMapping("/import")
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectSummary importFromGithub(@AuthenticationPrincipal AppUserDetails user,
                                           @Valid @RequestBody ImportGithubRequest req) {
        return projects.importFromGithub(user.getId(), req);
    }

    @GetMapping("/{id}")
    public ProjectDetail get(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return projects.detail(user.getId(), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        projects.delete(user.getId(), id);
    }

    @GetMapping("/{id}/tree")
    public TreeNode tree(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return projects.tree(user.getId(), id);
    }

    @GetMapping("/{id}/file")
    public FileContent file(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                            @RequestParam String path) {
        return projects.file(user.getId(), id, path);
    }

    @GetMapping("/{id}/issues")
    public List<IssueDto> issues(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                                 @RequestParam(required = false) String severity,
                                 @RequestParam(required = false) String category,
                                 @RequestParam(required = false) String q) {
        return projects.issues(user.getId(), id, severity, category, q);
    }

    @PostMapping("/{id}/analyze")
    public ReportDto analyze(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return analysis.analyze(user.getId(), id);
    }

    @GetMapping("/{id}/report")
    public ReportDto report(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return analysis.latest(user.getId(), id);
    }
}
