package com.buglens.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.stream.Collectors;

import com.buglens.ai.AiClient.SourceFile;
import com.buglens.domain.CodeIssue;
import com.buglens.domain.Project;
import com.buglens.domain.ProjectFile;
import com.buglens.domain.User;
import com.buglens.dto.ProjectDtos.FileContent;
import com.buglens.dto.ProjectDtos.ImportGithubRequest;
import com.buglens.dto.ProjectDtos.IssueDto;
import com.buglens.dto.ProjectDtos.LanguageShare;
import com.buglens.dto.ProjectDtos.ProjectDetail;
import com.buglens.dto.ProjectDtos.ProjectSummary;
import com.buglens.dto.ProjectDtos.ReportHistoryPoint;
import com.buglens.dto.ProjectDtos.TreeNode;
import com.buglens.exception.ApiException;
import com.buglens.github.GithubClient;
import com.buglens.github.GithubClient.RepoRef;
import com.buglens.repository.AiResultRepository;
import com.buglens.repository.AnalysisReportRepository;
import com.buglens.repository.CodeIssueRepository;
import com.buglens.repository.ProjectFileRepository;
import com.buglens.repository.ProjectRepository;
import com.buglens.repository.UserRepository;
import com.buglens.service.StorageService.StoredFile;
import com.buglens.util.JsonSupport;
import com.buglens.util.Languages;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** Project lifecycle: upload/import, file tree, file contents, issues, and deletion. */
@Service
public class ProjectService {

    private static final Map<String, Integer> SEVERITY_RANK = Map.of("critical", 0, "high", 1, "medium", 2, "low", 3);

    private final ProjectRepository projects;
    private final ProjectFileRepository files;
    private final CodeIssueRepository issues;
    private final AnalysisReportRepository reports;
    private final AiResultRepository aiResults;
    private final UserRepository users;
    private final StorageService storage;
    private final GithubClient github;
    private final ActivityService activity;
    private final ReportMapper mapper;
    private final JsonSupport json;

    public ProjectService(ProjectRepository projects, ProjectFileRepository files, CodeIssueRepository issues,
                          AnalysisReportRepository reports, AiResultRepository aiResults, UserRepository users,
                          StorageService storage, GithubClient github, ActivityService activity, ReportMapper mapper,
                          JsonSupport json) {
        this.projects = projects;
        this.files = files;
        this.issues = issues;
        this.reports = reports;
        this.aiResults = aiResults;
        this.users = users;
        this.storage = storage;
        this.github = github;
        this.activity = activity;
        this.mapper = mapper;
        this.json = json;
    }

    // ------------------------------------------------------------------ queries

    @Transactional(readOnly = true)
    public List<ProjectSummary> list(Long userId) {
        return projects.findByOwnerIdOrderByUpdatedAtDesc(userId).stream().map(this::summary).toList();
    }

    @Transactional(readOnly = true)
    public Project owned(Long userId, Long projectId) {
        return projects.findByIdAndOwnerId(projectId, userId).orElseThrow(() -> ApiException.notFound("Project"));
    }

    @Transactional(readOnly = true)
    public ProjectDetail detail(Long userId, Long projectId) {
        Project p = owned(userId, projectId);
        var latest = reports.findFirstByProjectIdOrderByCreatedAtDesc(projectId).map(mapper::toDto).orElse(null);
        List<ReportHistoryPoint> history = new ArrayList<>(
                reports.findTop12ByProjectIdOrderByCreatedAtDesc(projectId).stream().map(mapper::toPoint).toList());
        history.sort(Comparator.comparing(ReportHistoryPoint::createdAt));
        return new ProjectDetail(summary(p), latest, history);
    }

    @Transactional(readOnly = true)
    public TreeNode tree(Long userId, Long projectId) {
        Project p = owned(userId, projectId);
        Map<String, Integer> issueCounts = new HashMap<>();
        for (Object[] row : issues.countByPath(projectId)) {
            issueCounts.put((String) row[0], ((Number) row[1]).intValue());
        }
        MutableNode root = new MutableNode(p.getName(), "", true);
        for (ProjectFile f : files.findByProjectIdOrderByPathAsc(projectId)) {
            String[] parts = f.getPath().split("/");
            MutableNode node = root;
            StringBuilder prefix = new StringBuilder();
            for (int i = 0; i < parts.length - 1; i++) {
                prefix.append(i == 0 ? "" : "/").append(parts[i]);
                String dirPath = prefix.toString();
                String dirName = parts[i];
                node = node.children.computeIfAbsent(dirName, k -> new MutableNode(dirName, dirPath, true));
            }
            MutableNode leaf = new MutableNode(parts[parts.length - 1], f.getPath(), false);
            leaf.language = f.getLanguage();
            leaf.lines = f.getLines();
            leaf.issues = issueCounts.getOrDefault(f.getPath(), 0);
            node.children.put(leaf.name, leaf);
        }
        return root.toRecord();
    }

    @Transactional(readOnly = true)
    public FileContent file(Long userId, Long projectId, String path) {
        Project p = owned(userId, projectId);
        ProjectFile pf = files.findByProjectIdAndPath(projectId, path).orElseThrow(() -> ApiException.notFound("File " + path));
        String content = storage.read(p.getStoragePath(), path);
        List<IssueDto> list = issues.findByProjectIdAndPathOrderByLineAsc(projectId, path).stream().map(IssueDto::from).toList();
        return new FileContent(path, pf.getLanguage(), content, pf.getLines(), pf.getSizeBytes(), list,
                storage.hasBackup(projectId, path), com.buglens.util.NotebookConverter.isNotebook(path));
    }

    @Transactional(readOnly = true)
    public List<IssueDto> issues(Long userId, Long projectId, String severity, String category, String query) {
        owned(userId, projectId);
        String q = query == null ? "" : query.toLowerCase(Locale.ROOT).trim();
        return issues.findByProjectId(projectId).stream()
                .filter(i -> severity == null || severity.isBlank() || i.getSeverity().equalsIgnoreCase(severity))
                .filter(i -> category == null || category.isBlank() || i.getCategory().equalsIgnoreCase(category))
                .filter(i -> q.isEmpty() || (i.getTitle() + " " + i.getPath() + " " + i.getMessage())
                        .toLowerCase(Locale.ROOT).contains(q))
                .sorted(Comparator.comparing((CodeIssue i) -> SEVERITY_RANK.getOrDefault(i.getSeverity(), 9))
                        .thenComparing(CodeIssue::getPath)
                        .thenComparingInt(CodeIssue::getLine))
                .map(IssueDto::from)
                .toList();
    }

    // ------------------------------------------------------------------ creation

    @Transactional
    public ProjectSummary createFromUpload(Long userId, MultipartFile upload, String name, String description) {
        if (upload == null || upload.isEmpty()) {
            throw ApiException.badRequest("Choose a .zip file to upload.");
        }
        String original = Optional.ofNullable(upload.getOriginalFilename()).orElse("project.zip");
        if (!original.toLowerCase(Locale.ROOT).endsWith(".zip")) {
            throw ApiException.badRequest("Upload the project as a .zip file.");
        }
        String projectName = isBlank(name) ? original.replaceAll("(?i)\\.zip$", "") : name.trim();
        User owner = users.getReferenceById(userId);
        Project project = projects.save(new Project(owner, JsonSupport.truncate(projectName, 160),
                JsonSupport.truncate(description, 1000), Project.Source.UPLOAD));
        Path dir = storage.projectDir(project.getId());
        try (InputStream in = upload.getInputStream()) {
            indexProject(project, storage.extractZip(in, dir));
        } catch (IOException e) {
            storage.deleteQuietly(dir);
            throw ApiException.badRequest("Could not read the uploaded zip.");
        } catch (RuntimeException e) {
            storage.deleteQuietly(dir);
            throw e;
        }
        activity.record(userId, "PROJECT_CREATED",
                "Uploaded " + project.getName() + " (" + project.getFileCount() + " files)", project.getId(), null);
        return summary(project);
    }

    @Transactional
    public ProjectSummary importFromGithub(Long userId, ImportGithubRequest req) {
        RepoRef ref = GithubClient.parse(req.repo());
        JsonNode info = github.repo(ref);
        String branch = isBlank(req.branch()) ? info.path("default_branch").asText(null) : req.branch().trim();
        String name = isBlank(req.name()) ? ref.name() : req.name().trim();
        Project project = new Project(users.getReferenceById(userId), JsonSupport.truncate(name, 160),
                JsonSupport.truncate(info.path("description").asText(null), 1000), Project.Source.GITHUB);
        project.setRepoUrl(info.path("html_url").asText("https://github.com/" + ref.fullName()));
        project.setBranch(branch);
        projects.save(project);

        Path zip = github.downloadZip(ref, branch);
        Path dir = storage.projectDir(project.getId());
        try (InputStream in = Files.newInputStream(zip)) {
            indexProject(project, storage.extractZip(in, dir));
        } catch (IOException e) {
            storage.deleteQuietly(dir);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "Could not unpack the repository archive.");
        } catch (RuntimeException e) {
            storage.deleteQuietly(dir);
            throw e;
        } finally {
            try {
                Files.deleteIfExists(zip);
            } catch (IOException ignored) {
                // temp file cleanup is best-effort
            }
        }
        activity.record(userId, "PROJECT_CREATED",
                "Imported " + ref.fullName() + (branch == null ? "" : " @ " + branch), project.getId(), null);
        return summary(project);
    }

    @Transactional
    public void delete(Long userId, Long projectId) {
        Project p = owned(userId, projectId);
        String name = p.getName();
        issues.deleteByProjectId(projectId);
        reports.deleteByProjectId(projectId);
        aiResults.detachProject(projectId); // history stays in the user's History page
        files.deleteByProjectId(projectId);
        projects.delete(p);
        storage.deleteQuietly(storage.projectDir(projectId));
        storage.deleteBackups(projectId);
        activity.record(userId, "PROJECT_DELETED", "Deleted " + name, null, null);
    }

    // ------------------------------------------------------------------ helpers shared with AI services

    /** Reads an indexed file's content. */
    public String readFile(Project p, String path) {
        if (files.findByProjectIdAndPath(p.getId(), path).isEmpty()) {
            throw ApiException.notFound("File " + path);
        }
        return storage.read(p.getStoragePath(), path);
    }

    /** Reads a file already known to be indexed (no database lookup). */
    public String readIndexed(Project p, String path) {
        return storage.read(p.getStoragePath(), path);
    }

    public List<ProjectFile> indexedFiles(Long projectId) {
        return files.findByProjectIdOrderByPathAsc(projectId);
    }

    /** Loads every indexed file up to {@code maxBytes} each, for whole-project analysis. */
    public List<SourceFile> loadSources(Project p, long maxBytes) {
        List<SourceFile> out = new ArrayList<>();
        for (ProjectFile f : files.findByProjectIdOrderByPathAsc(p.getId())) {
            if (f.getSizeBytes() <= maxBytes) {
                out.add(new SourceFile(f.getPath(), f.getLanguage(), storage.read(p.getStoragePath(), f.getPath())));
            }
        }
        return out;
    }

    public ProjectSummary summary(Project p) {
        return new ProjectSummary(p.getId(), p.getName(), p.getDescription(), p.getSource().name(), p.getRepoUrl(),
                p.getBranch(), p.getFileCount(), p.getTotalLines(), p.getPrimaryLanguage(),
                json.readList(p.getLanguagesJson(), LanguageShare.class), p.getQualityScore(), p.getGrade(),
                p.getIssueCount(), p.getLastAnalyzedAt(), p.getCreatedAt(), p.getUpdatedAt());
    }

    private void indexProject(Project project, Path root) throws IOException {
        List<StoredFile> stored = storage.index(root);
        project.setStoragePath(root.toString());
        project.setFileCount(stored.size());
        project.setTotalLines(stored.stream().mapToLong(StoredFile::lines).sum());

        Map<String, Long> byLanguage = stored.stream()
                .filter(f -> Languages.inBreakdown(f.language()))
                .collect(Collectors.groupingBy(StoredFile::language, Collectors.summingLong(StoredFile::lines)));
        List<LanguageShare> shares = byLanguage.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .map(e -> new LanguageShare(Languages.display(e.getKey()), e.getValue()))
                .collect(Collectors.toCollection(ArrayList::new));
        if (shares.size() > 6) {
            long other = shares.subList(6, shares.size()).stream().mapToLong(LanguageShare::lines).sum();
            shares = new ArrayList<>(shares.subList(0, 6));
            shares.add(new LanguageShare("Other", other));
        }
        project.setLanguagesJson(json.write(shares));
        project.setPrimaryLanguage(shares.isEmpty() ? null : shares.get(0).name());
        files.saveAll(stored.stream()
                .map(f -> new ProjectFile(project, f.path(), f.language(), f.size(), f.lines()))
                .toList());
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    /** Mutable tree used while building the explorer, then frozen into {@link TreeNode} records. */
    private static final class MutableNode {
        final String name;
        final String path;
        final boolean dir;
        final Map<String, MutableNode> children = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        String language;
        int lines;
        int issues;

        MutableNode(String name, String path, boolean dir) {
            this.name = name;
            this.path = path;
            this.dir = dir;
        }

        TreeNode toRecord() {
            if (!dir) {
                return new TreeNode(name, path, "file", language, lines, issues, null);
            }
            Map<Boolean, List<MutableNode>> split = children.values().stream()
                    .collect(Collectors.partitioningBy(n -> n.dir, Collectors.toList()));
            List<TreeNode> kids = new ArrayList<>();
            split.get(true).forEach(n -> kids.add(n.toRecord()));
            split.get(false).forEach(n -> kids.add(n.toRecord()));
            int totalIssues = kids.stream().mapToInt(k -> k.issues() == null ? 0 : k.issues()).sum();
            int totalLines = kids.stream().mapToInt(k -> k.lines() == null ? 0 : k.lines()).sum();
            return new TreeNode(name, path, "dir", null, totalLines, totalIssues, kids);
        }
    }
}
