package com.buglens.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * One entry in a user's private history: the saved output of an AI action, an analysis run,
 * a fix, or one question-and-answer of a chat thread.
 */
@Entity
@Table(name = "ai_results", indexes = {
        @Index(name = "idx_ai_results_user", columnList = "user_id,created_at"),
        @Index(name = "idx_ai_results_project", columnList = "project_id,type"),
        @Index(name = "idx_ai_results_thread", columnList = "thread_id")
})
public class AiResult {

    public enum Type { ANALYSIS, BUGS, REVIEW, TESTS, DOCS, FIX, CHAT, EXPLAIN_ERROR }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    /** Null for actions outside a project (error explainer) or after the project was deleted. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id")
    private Project project;

    /** Kept so history still reads well after the project is deleted. */
    @Column(length = 160)
    private String projectName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Type type;

    @Column(length = 1024)
    private String path;

    @Column(name = "thread_id", length = 40)
    private String threadId;

    @Column(length = 300)
    private String title;

    @Column(length = 1000)
    private String summary;

    private String provider;

    @Column(length = 1_000_000)
    private String payloadJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected AiResult() {
    }

    public AiResult(User user, Project project, Type type, String path, String provider, String payloadJson) {
        this.user = user;
        this.project = project;
        this.projectName = project == null ? null : project.getName();
        this.type = type;
        this.path = path;
        this.provider = provider;
        this.payloadJson = payloadJson;
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public String getProjectName() { return projectName; }
    public Type getType() { return type; }
    public String getPath() { return path; }
    public String getThreadId() { return threadId; }
    public void setThreadId(String threadId) { this.threadId = threadId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getProvider() { return provider; }
    public String getPayloadJson() { return payloadJson; }
    public Instant getCreatedAt() { return createdAt; }
}
