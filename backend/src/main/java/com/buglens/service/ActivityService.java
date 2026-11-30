package com.buglens.service;

import java.util.List;

import com.buglens.domain.Activity;
import com.buglens.dto.DashboardDtos.ActivityDto;
import com.buglens.repository.ActivityRepository;
import org.springframework.stereotype.Service;

@Service
public class ActivityService {

    private final ActivityRepository activities;

    public ActivityService(ActivityRepository activities) {
        this.activities = activities;
    }

    public void record(Long userId, String type, String message, Long projectId, Long repoId) {
        String text = message.length() > 480 ? message.substring(0, 477) + "..." : message;
        activities.save(new Activity(userId, type, text, projectId, repoId));
    }

    public List<ActivityDto> recent(Long userId) {
        return activities.findTop15ByUserIdOrderByCreatedAtDesc(userId).stream().map(ActivityDto::from).toList();
    }
}
