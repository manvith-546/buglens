package com.buglens.web;

import com.buglens.dto.DashboardDtos.Dashboard;
import com.buglens.security.AppUserDetails;
import com.buglens.service.DashboardService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class DashboardController {

    private final DashboardService dashboard;

    public DashboardController(DashboardService dashboard) {
        this.dashboard = dashboard;
    }

    @GetMapping("/api/dashboard")
    public Dashboard dashboard(@AuthenticationPrincipal AppUserDetails user) {
        return dashboard.build(user.getId());
    }
}
