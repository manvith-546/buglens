package com.buglens.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

/** Timeline entry shown on the dashboard. */
@Entity
@Table(name = "activities", indexes = @Index(name = "idx_activities_user", columnList = "user_id,created_at"))
public class Activity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Long userId;

    /** e.g. PROJECT_CREATED, ANALYSIS, REVIEW, TESTS, DOCS, BUGS, ERROR_EXPLAINED, REPO_TRACKED */
    @Column(nullable = false, length = 30)
    private String type;

    @Column(nullable = false, length = 500)
    private String message;

    private Long projectId;
    private Long repoId;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected Activity() {
    }

    public Activity(Long userId, String type, String message, Long projectId, Long repoId) {
        this.userId = userId;
        this.type = type;
        this.message = message;
        this.projectId = projectId;
        this.repoId = repoId;
    }

    public Long getId() { return id; }
    public Long getUserId() { return userId; }
    public String getType() { return type; }
    public String getMessage() { return message; }
    public Long getProjectId() { return projectId; }
    public Long getRepoId() { return repoId; }
    public Instant getCreatedAt() { return createdAt; }
}
