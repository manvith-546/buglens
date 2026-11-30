package com.buglens.web;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.buglens.domain.AiResult;
import com.buglens.service.HistoryService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

/** Each user's history is private: other users can neither list, read nor delete it. */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:buglens-history;DB_CLOSE_DELAY=-1",
        "app.storage.root=${java.io.tmpdir}/buglens-history-projects"
})
class HistoryIsolationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper mapper;

    @Autowired
    HistoryService history;

    @Autowired
    TransactionTemplate tx;

    private JsonNode register(String email) throws Exception {
        String body = "{\"name\":\"User\",\"email\":\"" + email + "\",\"password\":\"long-enough-pw\"}";
        return mapper.readTree(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    @Test
    void historyIsVisibleOnlyToItsOwner() throws Exception {
        JsonNode alice = register("alice@example.com");
        JsonNode bob = register("bob@example.com");
        String aliceToken = "Bearer " + alice.path("token").asText();
        String bobToken = "Bearer " + bob.path("token").asText();
        long aliceId = alice.path("user").path("id").asLong();

        JsonNode payload = mapper.readTree(
                "{\"errorType\":\"KeyError\",\"title\":\"Dictionary key missing\",\"summary\":\"s\",\"provider\":\"test\"}");
        Long entryId = tx.execute(s -> history.record(aliceId, null, AiResult.Type.EXPLAIN_ERROR, null, null, payload).getId());

        mvc.perform(get("/api/history").header("Authorization", aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].title").value("KeyError: Dictionary key missing"))
                .andExpect(jsonPath("$.counts.EXPLAIN_ERROR").value(1));

        mvc.perform(get("/api/history").header("Authorization", bobToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(0)));
        mvc.perform(get("/api/history/" + entryId).header("Authorization", bobToken)).andExpect(status().isNotFound());
        mvc.perform(delete("/api/history/" + entryId).header("Authorization", bobToken)).andExpect(status().isNotFound());

        mvc.perform(get("/api/history/" + entryId).header("Authorization", aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.payload.errorType").value("KeyError"));
        mvc.perform(delete("/api/history/" + entryId).header("Authorization", aliceToken)).andExpect(status().isNoContent());
        mvc.perform(get("/api/history").header("Authorization", aliceToken)).andExpect(jsonPath("$.items", hasSize(0)));
    }
}
