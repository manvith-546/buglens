package com.buglens.repository;

import java.util.List;
import java.util.Optional;

import com.buglens.domain.TrackedRepo;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TrackedRepoRepository extends JpaRepository<TrackedRepo, Long> {

    List<TrackedRepo> findByOwnerIdOrderByCreatedAtDesc(Long ownerId);

    Optional<TrackedRepo> findByIdAndOwnerId(Long id, Long ownerId);

    boolean existsByOwnerIdAndFullNameIgnoreCase(Long ownerId, String fullName);

    long countByOwnerId(Long ownerId);
}
