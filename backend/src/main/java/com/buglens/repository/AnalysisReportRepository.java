package com.buglens.repository;

import java.util.List;
import java.util.Optional;

import com.buglens.domain.AnalysisReport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AnalysisReportRepository extends JpaRepository<AnalysisReport, Long> {

    Optional<AnalysisReport> findFirstByProjectIdOrderByCreatedAtDesc(Long projectId);

    List<AnalysisReport> findTop12ByProjectIdOrderByCreatedAtDesc(Long projectId);

    @Modifying
    @Query("delete from AnalysisReport r where r.project.id = :projectId")
    void deleteByProjectId(@Param("projectId") Long projectId);
}
