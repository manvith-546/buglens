package com.buglens.repository;

import java.util.List;

import com.buglens.domain.CodeIssue;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CodeIssueRepository extends JpaRepository<CodeIssue, Long> {

    List<CodeIssue> findByProjectId(Long projectId);

    List<CodeIssue> findByProjectIdAndPathOrderByLineAsc(Long projectId, String path);

    long countByProjectId(Long projectId);

    @Query("select i.path, count(i) from CodeIssue i where i.project.id = :projectId group by i.path")
    List<Object[]> countByPath(@Param("projectId") Long projectId);

    @Query("select i.severity, count(i) from CodeIssue i where i.project.owner.id = :ownerId group by i.severity")
    List<Object[]> countBySeverityForOwner(@Param("ownerId") Long ownerId);

    @Query("select count(i) from CodeIssue i where i.project.owner.id = :ownerId")
    long countForOwner(@Param("ownerId") Long ownerId);

    @Modifying
    @Query("delete from CodeIssue i where i.project.id = :projectId")
    void deleteByProjectId(@Param("projectId") Long projectId);

    @Modifying
    @Query("delete from CodeIssue i where i.project.id = :projectId and i.source = :source")
    void deleteByProjectIdAndSource(@Param("projectId") Long projectId, @Param("source") String source);

    @Modifying
    @Query("delete from CodeIssue i where i.project.id = :projectId and i.path = :path and i.source = :source")
    void deleteByProjectIdAndPathAndSource(@Param("projectId") Long projectId, @Param("path") String path,
                                           @Param("source") String source);
}
