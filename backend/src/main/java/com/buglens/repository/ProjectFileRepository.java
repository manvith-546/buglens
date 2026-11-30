package com.buglens.repository;

import java.util.List;
import java.util.Optional;

import com.buglens.domain.ProjectFile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProjectFileRepository extends JpaRepository<ProjectFile, Long> {

    List<ProjectFile> findByProjectIdOrderByPathAsc(Long projectId);

    Optional<ProjectFile> findByProjectIdAndPath(Long projectId, String path);

    @Modifying
    @Query("delete from ProjectFile f where f.project.id = :projectId")
    void deleteByProjectId(@Param("projectId") Long projectId);
}
