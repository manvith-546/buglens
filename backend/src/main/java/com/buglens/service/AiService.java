package com.buglens.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import com.buglens.ai.AiClient;
import com.buglens.ai.AiClient.ChatPayload;
import com.buglens.ai.AiClient.DocsPayload;
import com.buglens.ai.AiClient.ExplainPayload;
import com.buglens.ai.AiClient.FilePayload;
import com.buglens.ai.AiClient.SourceFile;
import com.buglens.domain.AiResult;
import com.buglens.domain.CodeIssue;
import com.buglens.domain.Project;
import com.buglens.domain.ProjectFile;
import com.buglens.dto.AiDtos.AiResultDto;
import com.buglens.dto.AiDtos.ChatRequest;
import com.buglens.dto.AiDtos.DocsRequest;
import com.buglens.dto.AiDtos.ExplainErrorRequest;
import com.buglens.exception.ApiException;
import com.buglens.repository.AiResultRepository;
import com.buglens.repository.CodeIssueRepository;
import com.buglens.repository.ProjectRepository;
import com.buglens.repository.UserRepository;
import com.buglens.util.JsonSupport;
import com.buglens.util.Languages;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** File-level AI actions (bugs, review, tests, docs), project chat, and the error explainer. */
@Service
public class AiService {

    private static final int CHAT_CONTEXT_BUDGET = 48_000;
    private static final int DOCS_CONTEXT_BUDGET = 45_000;
    private static final long MAX_SCAN_BYTES = 150_000;
    private static final Set<String> KEY_FILES = Set.of(
            "readme.md", "pom.xml", "build.gradle", "build.gradle.kts", "package.json", "requirements.txt",
            "pyproject.toml", "go.mod", "cargo.toml", "docker-compose.yml", "docker-compose.yaml", "dockerfile",
            "application.yml", "application.yaml", "application.properties", ".env.example", "vite.config.js",
            "vite.config.ts", "settings.py", "main.py", "app.py", "index.js", "main.ts", "main.jsx", "app.jsx");
    private static final Set<String> STOPWORDS = Set.of(
            "the", "and", "for", "with", "this", "that", "what", "how", "does", "where", "which", "why", "are",
            "can", "you", "explain", "show", "code", "file", "function", "class", "method", "about", "from", "work",
            "works", "used", "use", "when", "should", "would", "could", "please", "tell", "our", "into", "there");

    private final ProjectService projectService;
    private final ProjectRepository projects;
    private final CodeIssueRepository issues;
    private final AiResultRepository results;
    private final UserRepository users;
    private final AiClient ai;
    private final ReportMapper mapper;
    private final ActivityService activity;
    private final JsonSupport json;
    private final TransactionTemplate tx;
    private final HistoryService history;

    public AiService(ProjectService projectService, ProjectRepository projects, CodeIssueRepository issues,
                     AiResultRepository results, UserRepository users, AiClient ai, ReportMapper mapper,
                     ActivityService activity, JsonSupport json, TransactionTemplate tx, HistoryService history) {
        this.projectService = projectService;
        this.projects = projects;
        this.issues = issues;
        this.results = results;
        this.users = users;
        this.ai = ai;
        this.mapper = mapper;
        this.activity = activity;
        this.json = json;
        this.tx = tx;
        this.history = history;
    }

    // ------------------------------------------------------------------ file actions

    public JsonNode findBugs(Long userId, Long projectId, String path) {
        Project p = projectService.owned(userId, projectId);
        JsonNode res = ai.bugs(filePayload(p, path, null));
        tx.executeWithoutResult(status -> {
            Project project = projects.findById(projectId).orElseThrow(() -> ApiException.notFound("Project"));
            issues.deleteByProjectIdAndPathAndSource(projectId, path, "ai");
            List<CodeIssue> aiIssues = new ArrayList<>();
            for (JsonNode i : res.path("issues")) {
                if ("ai".equals(i.path("source").asText())) {
                    aiIssues.add(mapper.toIssue(project, i, "ai"));
                }
            }
            issues.saveAll(aiIssues);
            project.setIssueCount((int) issues.countByProjectId(projectId));
            save(userId, project, AiResult.Type.BUGS, path, res);
            activity.record(userId, "BUGS", "Scanned " + fileName(path) + " for bugs: "
                    + res.path("issues").size() + " finding(s)", projectId, null);
        });
        return res;
    }

    public JsonNode review(Long userId, Long projectId, String path) {
        Project p = projectService.owned(userId, projectId);
        JsonNode res = ai.review(filePayload(p, path, null));
        persist(userId, projectId, AiResult.Type.REVIEW, path, res, "REVIEW",
                "Reviewed " + fileName(path) + ": " + res.path("score").asInt() + "/100");
        return res;
    }

    public JsonNode tests(Long userId, Long projectId, String path, String framework) {
        Project p = projectService.owned(userId, projectId);
        JsonNode res = ai.tests(filePayload(p, path, framework));
        persist(userId, projectId, AiResult.Type.TESTS, path, res, "TESTS",
                "Generated " + res.path("cases").asInt() + " test case(s) for " + fileName(path));
        return res;
    }

    public JsonNode docs(Long userId, Long projectId, DocsRequest req) {
        Project p = projectService.owned(userId, projectId);
        JsonNode res;
        String path = null;
        if (req.projectScope()) {
            List<ProjectFile> indexed = projectService.indexedFiles(projectId);
            List<String> tree = indexed.stream().map(ProjectFile::getPath).limit(600).toList();
            res = ai.docs(new DocsPayload("project", p.getName(), null, null, null, keyFiles(p, indexed), tree));
        } else {
            if (req.path() == null || req.path().isBlank()) {
                throw ApiException.badRequest("Choose a file to document.");
            }
            path = req.path();
            String content = projectService.readFile(p, path);
            res = ai.docs(new DocsPayload("file", p.getName(), path, Languages.detect(path), content, List.of(), List.of()));
        }
        persist(userId, projectId, AiResult.Type.DOCS, path, res, "DOCS",
                path == null ? "Generated a README for " + p.getName() : "Documented " + fileName(path));
        return res;
    }

    public JsonNode chat(Long userId, Long projectId, ChatRequest req) {
        Project p = projectService.owned(userId, projectId);
        List<ProjectFile> indexed = projectService.indexedFiles(projectId);
        String question = req.messages().get(req.messages().size() - 1).content();
        List<SourceFile> context = selectContext(p, indexed, question, req.activePath());
        List<AiClient.ChatMessage> messages = req.messages().stream()
                .map(m -> new AiClient.ChatMessage("assistant".equals(m.role()) ? "assistant" : "user", m.content()))
                .toList();
        List<String> tree = indexed.stream().map(ProjectFile::getPath).limit(400).toList();
        JsonNode res = ai.chat(new ChatPayload(p.getName(), messages, context, tree, req.activePath()));

        // Every question and answer is saved to the user's private history, grouped by conversation.
        String threadId = req.threadId() == null || req.threadId().isBlank()
                ? java.util.UUID.randomUUID().toString() : req.threadId();
        ObjectNode turn = res.deepCopy();
        turn.put("question", question);
        tx.executeWithoutResult(status -> {
            Project project = projects.findById(projectId).orElseThrow(() -> ApiException.notFound("Project"));
            history.record(userId, project, AiResult.Type.CHAT, req.activePath(), threadId, turn);
        });
        ObjectNode out = res.deepCopy();
        out.put("threadId", threadId);
        return out;
    }

    // ------------------------------------------------------------------ error explainer

    public JsonNode explainError(Long userId, ExplainErrorRequest req) {
        JsonNode res = ai.explainError(new ExplainPayload(req.error(), req.code(), req.language()));
        tx.executeWithoutResult(status -> {
            save(userId, null, AiResult.Type.EXPLAIN_ERROR, null, res);
            activity.record(userId, "ERROR_EXPLAINED", "Explained " + res.path("errorType").asText("an error")
                    + ": " + res.path("title").asText(""), null, null);
        });
        return res;
    }

    @Transactional(readOnly = true)
    public List<AiResultDto> errorHistory(Long userId) {
        return results.findTop20ByUserIdAndTypeOrderByCreatedAtDesc(userId, AiResult.Type.EXPLAIN_ERROR)
                .stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public List<AiResultDto> history(Long userId, Long projectId, String type) {
        projectService.owned(userId, projectId);
        List<AiResult> list;
        if (type == null || type.isBlank()) {
            list = results.findTop20ByProjectIdOrderByCreatedAtDesc(projectId);
        } else {
            AiResult.Type t;
            try {
                t = AiResult.Type.valueOf(type.toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("Unknown result type: " + type);
            }
            list = results.findTop20ByProjectIdAndTypeOrderByCreatedAtDesc(projectId, t);
        }
        return list.stream().map(this::toDto).toList();
    }

    // ------------------------------------------------------------------ helpers

    private FilePayload filePayload(Project p, String path, String framework) {
        String content = projectService.readFile(p, path);
        return new FilePayload(path, Languages.detect(path), content, p.getName(), framework);
    }

    private void persist(Long userId, Long projectId, AiResult.Type type, String path, JsonNode res,
                         String activityType, String message) {
        tx.executeWithoutResult(status -> {
            Project project = projects.findById(projectId).orElseThrow(() -> ApiException.notFound("Project"));
            save(userId, project, type, path, res);
            activity.record(userId, activityType, message, projectId, null);
        });
    }

    private void save(Long userId, Project project, AiResult.Type type, String path, JsonNode res) {
        history.record(userId, project, type, path, null, res);
    }

    private AiResultDto toDto(AiResult r) {
        return new AiResultDto(r.getId(), r.getType().name(), r.getProject() == null ? null : r.getProject().getId(),
                r.getPath(), r.getProvider(), json.read(r.getPayloadJson()), r.getCreatedAt());
    }

    /** README, build files and entry points first, then the largest source files, within a budget. */
    private List<SourceFile> keyFiles(Project p, List<ProjectFile> indexed) {
        List<ProjectFile> ordered = new ArrayList<>();
        indexed.stream().filter(f -> KEY_FILES.contains(fileName(f.getPath()).toLowerCase(Locale.ROOT)))
                .sorted(Comparator.comparingInt(f -> f.getPath().split("/").length))
                .forEach(ordered::add);
        indexed.stream().filter(f -> Languages.isCode(f.getLanguage()) && !ordered.contains(f))
                .sorted(Comparator.comparingInt(ProjectFile::getLines).reversed())
                .limit(25)
                .forEach(ordered::add);
        return readWithinBudget(p, ordered, DOCS_CONTEXT_BUDGET, 10_000);
    }

    /** Scores files by keyword hits in path and content; the open file always comes first. */
    private List<SourceFile> selectContext(Project p, List<ProjectFile> indexed, String question, String activePath) {
        List<String> keywords = new ArrayList<>();
        for (String w : question.toLowerCase(Locale.ROOT).split("[^a-z0-9_.]+")) {
            if (w.length() >= 3 && !STOPWORDS.contains(w) && !keywords.contains(w)) {
                keywords.add(w);
            }
        }
        record Scored(ProjectFile file, int score) {
        }
        List<Scored> scored = new ArrayList<>();
        int scanned = 0;
        for (ProjectFile f : indexed) {
            int score = 0;
            String lowerPath = f.getPath().toLowerCase(Locale.ROOT);
            if (f.getPath().equals(activePath)) {
                score += 1000;
            }
            for (String k : keywords) {
                if (lowerPath.contains(k)) {
                    score += 25;
                }
            }
            if (!keywords.isEmpty() && f.getSizeBytes() <= MAX_SCAN_BYTES && scanned < 1500) {
                scanned++;
                String content = projectService.readIndexed(p, f.getPath()).toLowerCase(Locale.ROOT);
                for (String k : keywords) {
                    int idx = 0;
                    int hits = 0;
                    while ((idx = content.indexOf(k, idx)) >= 0 && hits < 15) {
                        hits++;
                        idx += k.length();
                    }
                    score += hits;
                }
            }
            if (fileName(f.getPath()).equalsIgnoreCase("README.md")) {
                score += 3;
            }
            if (score > 0) {
                scored.add(new Scored(f, score));
            }
        }
        List<ProjectFile> chosen = scored.stream()
                .sorted(Comparator.comparingInt(Scored::score).reversed())
                .limit(6)
                .map(Scored::file)
                .toList();
        return readWithinBudget(p, chosen, CHAT_CONTEXT_BUDGET, 14_000);
    }

    private List<SourceFile> readWithinBudget(Project p, List<ProjectFile> candidates, int budget, int perFile) {
        List<SourceFile> out = new ArrayList<>();
        int used = 0;
        for (ProjectFile f : candidates) {
            if (used >= budget) {
                break;
            }
            String content = projectService.readIndexed(p, f.getPath());
            int allowed = Math.min(perFile, budget - used);
            if (content.length() > allowed) {
                content = content.substring(0, allowed) + "\n... (truncated)";
            }
            used += content.length();
            out.add(new SourceFile(f.getPath(), f.getLanguage(), content));
        }
        return out;
    }

    private static String fileName(String path) {
        return path == null ? "" : path.substring(path.lastIndexOf('/') + 1);
    }
}
