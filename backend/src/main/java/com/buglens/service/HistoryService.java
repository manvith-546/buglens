package com.buglens.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.buglens.domain.AiResult;
import com.buglens.domain.Project;
import com.buglens.dto.HistoryDtos.ChatThread;
import com.buglens.dto.HistoryDtos.ChatTurn;
import com.buglens.dto.HistoryDtos.HistoryDetail;
import com.buglens.dto.HistoryDtos.HistoryItem;
import com.buglens.dto.HistoryDtos.HistoryPage;
import com.buglens.exception.ApiException;
import com.buglens.repository.AiResultRepository;
import com.buglens.repository.UserRepository;
import com.buglens.util.JsonSupport;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Each user's private history. Every query is scoped to the signed-in user, so nobody can
 * see or delete another person's entries.
 */
@Service
public class HistoryService {

    private final AiResultRepository results;
    private final UserRepository users;
    private final JsonSupport json;

    public HistoryService(AiResultRepository results, UserRepository users, JsonSupport json) {
        this.results = results;
        this.users = users;
        this.json = json;
    }

    /** Saves one entry. Call inside a transaction. */
    public AiResult record(Long userId, Project project, AiResult.Type type, String path, String threadId,
                           JsonNode payload) {
        AiResult r = new AiResult(users.getReferenceById(userId), project, type, path,
                JsonSupport.truncate(payload.path("provider").asText(""), 255), json.write(payload));
        HistoryText.Text text = HistoryText.describe(type, path, project == null ? null : project.getName(), payload);
        r.setTitle(JsonSupport.truncate(text.title(), 300));
        r.setSummary(JsonSupport.truncate(text.summary(), 1000));
        r.setThreadId(threadId);
        return results.save(r);
    }

    @Transactional(readOnly = true)
    public HistoryPage page(Long userId, String type, Long projectId, String query, int page, int size) {
        AiResult.Type t = parseType(type);
        String q = query == null || query.isBlank() ? null : "%" + query.trim().toLowerCase(Locale.ROOT) + "%";
        Specification<AiResult> spec = (root, cq, cb) -> {
            List<Predicate> where = new ArrayList<>();
            where.add(cb.equal(root.get("user").get("id"), userId));
            if (t != null) {
                where.add(cb.equal(root.get("type"), t));
            }
            if (projectId != null) {
                where.add(cb.equal(root.get("project").get("id"), projectId));
            }
            if (q != null) {
                where.add(cb.or(
                        cb.like(cb.lower(root.<String>get("title")), q),
                        cb.like(cb.lower(root.<String>get("summary")), q),
                        cb.like(cb.lower(root.<String>get("path")), q),
                        cb.like(cb.lower(root.<String>get("projectName")), q)));
            }
            return cb.and(where.toArray(new Predicate[0]));
        };
        int safeSize = Math.max(1, Math.min(size, 100));
        Page<AiResult> result = results.findAll(spec,
                PageRequest.of(Math.max(0, page), safeSize, Sort.by(Sort.Direction.DESC, "createdAt", "id")));
        Map<String, Long> counts = new LinkedHashMap<>();
        for (AiResult.Type each : AiResult.Type.values()) {
            counts.put(each.name(), 0L);
        }
        for (Object[] row : results.countByTypeForUser(userId)) {
            counts.put(((AiResult.Type) row[0]).name(), ((Number) row[1]).longValue());
        }
        return new HistoryPage(result.getContent().stream().map(HistoryItem::from).toList(), result.getNumber(),
                safeSize, result.getTotalElements(), result.hasNext(), counts);
    }

    @Transactional(readOnly = true)
    public HistoryDetail detail(Long userId, Long id) {
        AiResult r = owned(userId, id);
        return new HistoryDetail(HistoryItem.from(r), json.read(r.getPayloadJson()));
    }

    @Transactional
    public void delete(Long userId, Long id) {
        results.delete(owned(userId, id));
    }

    @Transactional
    public void clear(Long userId, String type) {
        AiResult.Type t = parseType(type);
        if (t == null) {
            results.deleteAllForUser(userId);
        } else {
            results.deleteAllForUserAndType(userId, t);
        }
    }

    // ------------------------------------------------------------------ chat threads

    @Transactional(readOnly = true)
    public List<ChatThread> threads(Long userId, Long projectId) {
        Map<String, List<AiResult>> grouped = new LinkedHashMap<>();
        for (AiResult r : results.findTop300ByUserIdAndProjectIdAndTypeOrderByCreatedAtDesc(userId, projectId,
                AiResult.Type.CHAT)) {
            grouped.computeIfAbsent(r.getThreadId() == null ? "legacy-" + r.getId() : r.getThreadId(),
                    k -> new ArrayList<>()).add(r);
        }
        List<ChatThread> threads = new ArrayList<>();
        grouped.forEach((threadId, turns) -> {
            AiResult first = turns.get(turns.size() - 1);
            threads.add(new ChatThread(threadId, first.getTitle(), turns.size() * 2, turns.get(0).getCreatedAt()));
        });
        return threads;
    }

    @Transactional(readOnly = true)
    public List<ChatTurn> thread(Long userId, String threadId) {
        List<AiResult> turns = results.findByUserIdAndThreadIdOrderByCreatedAtAsc(userId, threadId);
        if (turns.isEmpty()) {
            throw ApiException.notFound("Conversation");
        }
        return turns.stream().map(r -> {
            JsonNode p = json.read(r.getPayloadJson());
            return new ChatTurn(r.getId(), p.path("question").asText(""), p, r.getCreatedAt());
        }).toList();
    }

    @Transactional
    public void deleteThread(Long userId, String threadId) {
        results.deleteThread(userId, threadId);
    }

    private AiResult owned(Long userId, Long id) {
        return results.findByIdAndUserId(id, userId).orElseThrow(() -> ApiException.notFound("History entry"));
    }

    private static AiResult.Type parseType(String type) {
        if (type == null || type.isBlank() || "ALL".equalsIgnoreCase(type)) {
            return null;
        }
        try {
            return AiResult.Type.valueOf(type.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("Unknown history type: " + type);
        }
    }
}
