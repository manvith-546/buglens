package com.buglens.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/** A GitHub repository the user follows. The latest API snapshot is cached as JSON. */
@Entity
@Table(name = "tracked_repos", uniqueConstraints = @UniqueConstraint(columnNames = {"owner_id", "full_name"}))
public class TrackedRepo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id")
    private User owner;

    @Column(name = "full_name", nullable = false, length = 200)
    private String fullName;

    private String htmlUrl;

    @Column(length = 1000)
    private String description;

    private String defaultBranch;
    private int stars;
    private int forks;
    private int watchers;
    private int openIssues;
    private int openPulls;

    @Column(length = 40)
    private String language;

    @Column(length = 1000)
    private String topics;

    private Instant pushedAt;
    private Instant lastSyncedAt;

    @Column(length = 1_000_000)
    private String snapshotJson;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected TrackedRepo() {
    }

    public TrackedRepo(User owner, String fullName) {
        this.owner = owner;
        this.fullName = fullName;
    }

    public Long getId() { return id; }
    public User getOwner() { return owner; }
    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }
    public String getHtmlUrl() { return htmlUrl; }
    public void setHtmlUrl(String htmlUrl) { this.htmlUrl = htmlUrl; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getDefaultBranch() { return defaultBranch; }
    public void setDefaultBranch(String defaultBranch) { this.defaultBranch = defaultBranch; }
    public int getStars() { return stars; }
    public void setStars(int stars) { this.stars = stars; }
    public int getForks() { return forks; }
    public void setForks(int forks) { this.forks = forks; }
    public int getWatchers() { return watchers; }
    public void setWatchers(int watchers) { this.watchers = watchers; }
    public int getOpenIssues() { return openIssues; }
    public void setOpenIssues(int openIssues) { this.openIssues = openIssues; }
    public int getOpenPulls() { return openPulls; }
    public void setOpenPulls(int openPulls) { this.openPulls = openPulls; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public String getTopics() { return topics; }
    public void setTopics(String topics) { this.topics = topics; }
    public Instant getPushedAt() { return pushedAt; }
    public void setPushedAt(Instant pushedAt) { this.pushedAt = pushedAt; }
    public Instant getLastSyncedAt() { return lastSyncedAt; }
    public void setLastSyncedAt(Instant lastSyncedAt) { this.lastSyncedAt = lastSyncedAt; }
    public String getSnapshotJson() { return snapshotJson; }
    public void setSnapshotJson(String snapshotJson) { this.snapshotJson = snapshotJson; }
    public Instant getCreatedAt() { return createdAt; }
}
