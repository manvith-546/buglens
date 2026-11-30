package com.buglens.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;

/** A finding from static analysis ("static") or the bug finder ("ai"). */
@Entity
@Table(name = "code_issues", indexes = {
        @Index(name = "idx_issues_project", columnList = "project_id"),
        @Index(name = "idx_issues_project_path", columnList = "project_id,path")
})
public class CodeIssue {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "code_issue_seq")
    @SequenceGenerator(name = "code_issue_seq", sequenceName = "code_issue_seq", allocationSize = 50)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id")
    private Project project;

    @Column(nullable = false, length = 1024)
    private String path;

    private int line;
    private Integer endLine;

    /** critical | high | medium | low */
    @Column(nullable = false, length = 10)
    private String severity;

    /** bug | security | performance | maintainability | style */
    @Column(nullable = false, length = 20)
    private String category;

    @Column(length = 20)
    private String rule;

    @Column(nullable = false, length = 300)
    private String title;

    @Column(length = 4000)
    private String message;

    @Column(length = 4000)
    private String suggestion;

    /** static | ai */
    @Column(nullable = false, length = 10)
    private String source;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected CodeIssue() {
    }

    public CodeIssue(Project project, String path, int line, Integer endLine, String severity, String category,
                     String rule, String title, String message, String suggestion, String source) {
        this.project = project;
        this.path = path;
        this.line = line;
        this.endLine = endLine;
        this.severity = severity;
        this.category = category;
        this.rule = rule;
        this.title = title;
        this.message = message;
        this.suggestion = suggestion;
        this.source = source;
    }

    public Long getId() { return id; }
    public Project getProject() { return project; }
    public String getPath() { return path; }
    public int getLine() { return line; }
    public Integer getEndLine() { return endLine; }
    public String getSeverity() { return severity; }
    public String getCategory() { return category; }
    public String getRule() { return rule; }
    public String getTitle() { return title; }
    public String getMessage() { return message; }
    public String getSuggestion() { return suggestion; }
    public String getSource() { return source; }
    public Instant getCreatedAt() { return createdAt; }
}
