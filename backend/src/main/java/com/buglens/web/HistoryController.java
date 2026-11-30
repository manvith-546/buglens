package com.buglens.web;

import com.buglens.dto.HistoryDtos.HistoryDetail;
import com.buglens.dto.HistoryDtos.HistoryPage;
import com.buglens.security.AppUserDetails;
import com.buglens.service.HistoryService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in user's private history of everything they ran in BugLens. */
@RestController
@RequestMapping("/api/history")
public class HistoryController {

    private final HistoryService history;

    public HistoryController(HistoryService history) {
        this.history = history;
    }

    @GetMapping
    public HistoryPage list(@AuthenticationPrincipal AppUserDetails user,
                            @RequestParam(required = false) String type,
                            @RequestParam(required = false) Long projectId,
                            @RequestParam(required = false) String q,
                            @RequestParam(defaultValue = "0") int page,
                            @RequestParam(defaultValue = "25") int size) {
        return history.page(user.getId(), type, projectId, q, page, size);
    }

    @GetMapping("/{id}")
    public HistoryDetail get(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        return history.detail(user.getId(), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserDetails user, @PathVariable Long id) {
        history.delete(user.getId(), id);
    }

    /** Clears all history, or only one type when {@code type} is given. */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clear(@AuthenticationPrincipal AppUserDetails user, @RequestParam(required = false) String type) {
        history.clear(user.getId(), type);
    }
}
