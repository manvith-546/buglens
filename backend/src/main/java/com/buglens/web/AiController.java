package com.buglens.web;

import java.util.List;

import com.buglens.dto.AiDtos.AiResultDto;
import com.buglens.dto.AiDtos.ApplyRequest;
import com.buglens.dto.AiDtos.FixRequest;
import com.buglens.dto.AiDtos.RevertRequest;
import com.buglens.dto.HistoryDtos.ChatThread;
import com.buglens.dto.HistoryDtos.ChatTurn;
import com.buglens.service.FixService;
import com.buglens.service.HistoryService;
import com.buglens.service.ProjectService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import com.buglens.dto.AiDtos.ChatRequest;
import com.buglens.dto.AiDtos.DocsRequest;
import com.buglens.dto.AiDtos.ExplainErrorRequest;
import com.buglens.dto.AiDtos.FileActionRequest;
import com.buglens.security.AppUserDetails;
import com.buglens.service.AiService;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** AI actions. Responses are passed through from the AI service and also saved to history. */
@RestController
public class AiController {

    private final AiService ai;
    private final FixService fixes;
    private final HistoryService history;
    private final ProjectService projects;

    public AiController(AiService ai, FixService fixes, HistoryService history, ProjectService projects) {
        this.ai = ai;
        this.fixes = fixes;
        this.history = history;
        this.projects = projects;
    }

    @PostMapping("/api/projects/{id}/ai/bugs")
    public JsonNode bugs(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                         @Valid @RequestBody FileActionRequest req) {
        return ai.findBugs(user.getId(), id, req.path());
    }

    @PostMapping("/api/projects/{id}/ai/review")
    public JsonNode review(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                           @Valid @RequestBody FileActionRequest req) {
        return ai.review(user.getId(), id, req.path());
    }

    @PostMapping("/api/projects/{id}/ai/tests")
    public JsonNode tests(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                          @Valid @RequestBody FileActionRequest req) {
        return ai.tests(user.getId(), id, req.path(), req.framework());
    }

    @PostMapping("/api/projects/{id}/ai/docs")
    public JsonNode docs(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                         @RequestBody DocsRequest req) {
        return ai.docs(user.getId(), id, req);
    }

    @PostMapping("/api/projects/{id}/ai/chat")
    public JsonNode chat(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                         @Valid @RequestBody ChatRequest req) {
        return ai.chat(user.getId(), id, req);
    }

    @GetMapping("/api/projects/{id}/ai/chat/threads")
    public List<ChatThread> threads(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        projects.owned(user.getId(), id);
        return history.threads(user.getId(), id);
    }

    @GetMapping("/api/ai/chat/threads/{threadId}")
    public List<ChatTurn> thread(@AuthenticationPrincipal AppUserDetails user, @PathVariable String threadId) {
        return history.thread(user.getId(), threadId);
    }

    @DeleteMapping("/api/ai/chat/threads/{threadId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteThread(@AuthenticationPrincipal AppUserDetails user, @PathVariable String threadId) {
        history.deleteThread(user.getId(), threadId);
    }

    /** Fix it: corrected code for a file (all findings, or only the given issue ids). */
    @PostMapping("/api/projects/{id}/ai/fix")
    public JsonNode fix(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                        @Valid @RequestBody FixRequest req) {
        return fixes.fix(user.getId(), id, req);
    }

    /** Saves corrected code into the project's copy of the file (a backup is kept for undo). */
    @PostMapping("/api/projects/{id}/files/apply")
    public FixService.ApplyResult apply(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                                        @Valid @RequestBody ApplyRequest req) {
        return fixes.apply(user.getId(), id, req.path(), req.content());
    }

    @PostMapping("/api/projects/{id}/files/undo")
    public FixService.ApplyResult undo(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                                       @Valid @RequestBody RevertRequest req) {
        return fixes.undo(user.getId(), id, req.path());
    }

    @GetMapping("/api/projects/{id}/ai/history")
    public List<AiResultDto> history(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id,
                                     @RequestParam(required = false) String type) {
        return ai.history(user.getId(), id, type);
    }

    @PostMapping("/api/ai/explain-error")
    public JsonNode explainError(@AuthenticationPrincipal AppUserDetails user,
                                 @Valid @RequestBody ExplainErrorRequest req) {
        return ai.explainError(user.getId(), req);
    }

    @GetMapping("/api/ai/explain-error/history")
    public List<AiResultDto> errorHistory(@AuthenticationPrincipal AppUserDetails user) {
        return ai.errorHistory(user.getId());
    }
}
