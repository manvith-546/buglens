package com.buglens.config;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** HTTP clients for the Python AI service and the GitHub REST API. */
@Configuration
public class HttpClientsConfig {

    @Bean
    @Qualifier("aiRestClient")
    public RestClient aiRestClient(RestClient.Builder builder, AppProperties props) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5_000);
        factory.setReadTimeout(props.ai().timeoutSeconds() * 1000);
        return builder
                .baseUrl(props.ai().baseUrl())
                .requestFactory(factory)
                .build();
    }

    @Bean
    @Qualifier("githubRestClient")
    public RestClient githubRestClient(RestClient.Builder builder, AppProperties props) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(10_000);
        factory.setReadTimeout(120_000);
        RestClient.Builder b = builder
                .baseUrl(props.github().apiUrl())
                .requestFactory(factory)
                .defaultHeader("Accept", "application/vnd.github+json")
                .defaultHeader("X-GitHub-Api-Version", "2022-11-28")
                .defaultHeader("User-Agent", "BugLens");
        if (props.github().hasToken()) {
            b.defaultHeader("Authorization", "Bearer " + props.github().token());
        }
        return b.build();
    }
}
