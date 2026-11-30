package com.buglens.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Swagger UI at /swagger-ui.html with a "Authorize" button for the JWT. */
@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI bugLensOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("BugLens API")
                        .version("1.1.0")
                        .description("AI developer workspace: projects, analysis, AI actions and GitHub tracking."))
                .components(new Components().addSecuritySchemes("bearer",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList("bearer"));
    }
}
