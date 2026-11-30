package com.buglens.github;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.buglens.exception.ApiException;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class GithubClientParseTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "spring-projects/spring-boot",
            "github.com/spring-projects/spring-boot",
            "https://github.com/spring-projects/spring-boot",
            "https://github.com/spring-projects/spring-boot.git",
            "https://github.com/spring-projects/spring-boot/tree/main/docs",
            "  https://github.com/spring-projects/spring-boot/  "})
    void acceptsCommonForms(String input) {
        GithubClient.RepoRef ref = GithubClient.parse(input);
        assertEquals("spring-projects", ref.owner());
        assertEquals("spring-boot", ref.name());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "spring-boot", "https://gitlab.com"})
    void rejectsInvalidInput(String input) {
        assertThrows(ApiException.class, () -> GithubClient.parse(input));
    }
}
