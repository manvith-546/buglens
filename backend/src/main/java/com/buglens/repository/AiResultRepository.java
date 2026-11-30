package com.buglens.repository;

import java.util.List;
import java.util.Optional;

import com.buglens.domain.AiResult;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AiResultRepository extends JpaRepository<AiResult, Long>, JpaSpecificationExecutor<AiResult> {

    List<AiResult> findTop20ByProjectIdAndTypeOrderByCreatedAtDesc(Long projectId, AiResult.Type type);

    List<AiResult> findTop20ByProjectIdOrderByCreatedAtDesc(Long projectId);

    List<AiResult> findTop20ByUserIdAndTypeOrderByCreatedAtDesc(Long userId, AiResult.Type type);

    List<AiResult> findTop300ByUserIdAndProjectIdAndTypeOrderByCreatedAtDesc(Long userId, Long projectId, AiResult.Type type);

    List<AiResult> findByUserIdAndThreadIdOrderByCreatedAtAsc(Long userId, String threadId);

    Optional<AiResult> findByIdAndUserId(Long id, Long userId);

    long countByUserIdAndType(Long userId, AiResult.Type type);

    @Query("select r.type, count(r) from AiResult r where r.user.id = :userId group by r.type")
    List<Object[]> countByTypeForUser(@Param("userId") Long userId);

    /** History survives project deletion: the link is removed, the entries stay. */
    @Modifying
    @Query("update AiResult r set r.project = null where r.project.id = :projectId")
    void detachProject(@Param("projectId") Long projectId);

    @Modifying
    @Query("delete from AiResult r where r.user.id = :userId")
    void deleteAllForUser(@Param("userId") Long userId);

    @Modifying
    @Query("delete from AiResult r where r.user.id = :userId and r.type = :type")
    void deleteAllForUserAndType(@Param("userId") Long userId, @Param("type") AiResult.Type type);

    @Modifying
    @Query("delete from AiResult r where r.user.id = :userId and r.threadId = :threadId")
    void deleteThread(@Param("userId") Long userId, @Param("threadId") String threadId);
}
