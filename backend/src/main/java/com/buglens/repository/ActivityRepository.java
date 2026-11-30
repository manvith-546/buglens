package com.buglens.repository;

import java.util.List;

import com.buglens.domain.Activity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ActivityRepository extends JpaRepository<Activity, Long> {

    List<Activity> findTop15ByUserIdOrderByCreatedAtDesc(Long userId);
}
