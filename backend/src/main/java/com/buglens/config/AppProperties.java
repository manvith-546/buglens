package com.buglens.config;

import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Typed view of the {@code app.*} settings in application.yml. */
@ConfigurationProperties(prefix = "app")
public record AppProperties(Jwt jwt, Ai ai, Github github, Storage storage, Cors cors) {

    public record Jwt(String secret, long expirationMinutes) {
    }

    public record Ai(String baseUrl, int timeoutSeconds) {
    }

    public record Github(String apiUrl, String token) {
        public boolean hasToken() {
            return token != null && !token.isBlank();
        }
    }

    public record Storage(String root, long maxFileBytes, int maxFiles, long maxTotalBytes, long maxAnalysisFileBytes) {
    }

    public record Cors(List<String> allowedOrigins) {
    }
}
