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

/** One full-project analysis run. Nested structures are stored as JSON text. */
@Entity
@Table(name = "analysis_reports")
public class AnalysisReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id")
    private Project project;

    private double qualityScore;

    @Column(length = 2)
    private String grade;

    @Column(length = 8000)
    private String summary;

    private String provider;
    private int issueCount;

    @Column(length = 20000)
    private String metricsJson;

    @Column(length = 20000)
    private String languagesJson;

    @Column(length = 20000)
    private String hotspotsJson;

    @Column(length = 2000)
    private String severityJson;

    @Column(length = 2000)
    private String categoryJson;

    @Column(length = 2000)
    private String breakdownJson;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected AnalysisReport() {
    }

    public AnalysisReport(Project project) {
        this.project = project;
    }

    public Long getId() { return id; }
    public Project getProject() { return project; }
    public double getQualityScore() { return qualityScore; }
    public void setQualityScore(double qualityScore) { this.qualityScore = qualityScore; }
    public String getGrade() { return grade; }
    public void setGrade(String grade) { this.grade = grade; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public int getIssueCount() { return issueCount; }
    public void setIssueCount(int issueCount) { this.issueCount = issueCount; }
    public String getMetricsJson() { return metricsJson; }
    public void setMetricsJson(String metricsJson) { this.metricsJson = metricsJson; }
    public String getLanguagesJson() { return languagesJson; }
    public void setLanguagesJson(String languagesJson) { this.languagesJson = languagesJson; }
    public String getHotspotsJson() { return hotspotsJson; }
    public void setHotspotsJson(String hotspotsJson) { this.hotspotsJson = hotspotsJson; }
    public String getSeverityJson() { return severityJson; }
    public void setSeverityJson(String severityJson) { this.severityJson = severityJson; }
    public String getCategoryJson() { return categoryJson; }
    public void setCategoryJson(String categoryJson) { this.categoryJson = categoryJson; }
    public String getBreakdownJson() { return breakdownJson; }
    public void setBreakdownJson(String breakdownJson) { this.breakdownJson = breakdownJson; }
    public Instant getCreatedAt() { return createdAt; }
}
