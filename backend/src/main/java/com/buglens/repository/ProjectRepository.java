package com.buglens.repository;

import java.util.List;
import java.util.Optional;

import com.buglens.domain.Project;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProjectRepository extends JpaRepository<Project, Long> {

    List<Project> findByOwnerIdOrderByUpdatedAtDesc(Long ownerId);

    Optional<Project> findByIdAndOwnerId(Long id, Long ownerId);

    long countByOwnerId(Long ownerId);

    @Query("select coalesce(sum(p.fileCount), 0) from Project p where p.owner.id = :ownerId")
    long sumFiles(@Param("ownerId") Long ownerId);

    @Query("select coalesce(sum(p.totalLines), 0) from Project p where p.owner.id = :ownerId")
    long sumLines(@Param("ownerId") Long ownerId);

    @Query("select avg(p.qualityScore) from Project p where p.owner.id = :ownerId and p.qualityScore is not null")
    Double averageQuality(@Param("ownerId") Long ownerId);
}
