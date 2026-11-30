package com.buglens;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * BugLens – AI Developer Workspace.
 *
 * <p>REST API that manages users, projects, GitHub tracking and analysis history,
 * and orchestrates calls to the Python AI service.</p>
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class BugLensApplication {

    public static void main(String[] args) {
        SpringApplication.run(BugLensApplication.class, args);
    }
}
