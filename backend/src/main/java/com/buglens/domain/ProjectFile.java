package com.buglens.domain;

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

/** Index entry for one source file of a project (content stays on disk). */
@Entity
@Table(name = "project_files", indexes = @Index(name = "idx_project_files_project", columnList = "project_id"))
public class ProjectFile {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "project_file_seq")
    @SequenceGenerator(name = "project_file_seq", sequenceName = "project_file_seq", allocationSize = 50)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id")
    private Project project;

    @Column(nullable = false, length = 1024)
    private String path;

    @Column(length = 40)
    private String language;

    private long sizeBytes;
    private int lines;

    protected ProjectFile() {
    }

    public ProjectFile(Project project, String path, String language, long sizeBytes, int lines) {
        this.project = project;
        this.path = path;
        this.language = language;
        this.sizeBytes = sizeBytes;
        this.lines = lines;
    }

    public Long getId() { return id; }
    public Project getProject() { return project; }
    public String getPath() { return path; }
    public String getLanguage() { return language; }
    public long getSizeBytes() { return sizeBytes; }
    public void setSizeBytes(long sizeBytes) { this.sizeBytes = sizeBytes; }
    public int getLines() { return lines; }
    public void setLines(int lines) { this.lines = lines; }
}
