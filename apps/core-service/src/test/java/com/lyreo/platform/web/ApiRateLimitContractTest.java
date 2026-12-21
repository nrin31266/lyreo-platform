package com.lyreo.platform.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.lyreo.platform.bootstrap.ApiRateLimitConfiguration;
import com.lyreo.platform.observability.CorrelationIdFilter;
import com.lyreo.platform.security.LocalRateLimitService;
import java.time.Duration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.filter.OncePerRequestFilter;

class ApiRateLimitContractTest {

    private MockMvc mockMvc;
    @RestController
    static class RateLimitTestController {
        @GetMapping("/api/v1/test/limited")
        public ResponseEntity<String> limited() {
            return ResponseEntity.ok("success");
        }

        @PostMapping({"/api/v1/learner/feedback", "/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/lessons/mine",
            "/api/v1/lessons/mine/inspect", "/api/v1/lessons/mine/id/cancel"})
        public ResponseEntity<Void> auth() {
            return ResponseEntity.ok().build();
        }
    }

    @Test
    void feedbackHasAnIndependentWriteBudget() throws Exception {
        mockMvc.perform(post("/api/v1/learner/feedback")).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/learner/feedback")).andExpect(status().isTooManyRequests())
            .andExpect(header().exists("Retry-After")).andExpect(jsonPath("$.code").value("RATE_LIMITED"));
        mockMvc.perform(get("/api/v1/test/limited")).andExpect(status().isOk());
    }

    @BeforeEach
    void setUp() {
        ApiRateLimitConfiguration config = new ApiRateLimitConfiguration();
        OncePerRequestFilter filter = config.apiRateLimitFilter(
            new LocalRateLimitService(2, Duration.ofMinutes(1)),
            new LocalRateLimitService(1, Duration.ofMinutes(1)),
            new ApiProblemWriter(TestMappers.productionJsonMapper())
        );

        mockMvc = MockMvcBuilders.standaloneSetup(new RateLimitTestController())
            .setControllerAdvice(new ApiExceptionHandler())
            .addFilters(new CorrelationIdFilter(), filter)
            .build();
    }

    @Test
    void loginAndRegistrationShareAStricterBucketPerRemoteIp() throws Exception {
        mockMvc.perform(post("/api/v1/auth/login")).andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/auth/register").header("X-Forwarded-For", "203.0.113.42"))
            .andExpect(status().isTooManyRequests())
            .andExpect(header().exists("Retry-After"))
            .andExpect(jsonPath("$.code").value("RATE_LIMITED"));

        mockMvc.perform(post("/api/v1/auth/register").with(request -> {
                request.setRemoteAddr("203.0.113.42");
                return request;
            }))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/test/limited")).andExpect(status().isOk());
    }

    @Test
    void inspectionsAndCreationShareAnIpBudgetWithoutBlockingCancellationOrLogin() throws Exception {
        mockMvc.perform(post("/api/v1/lessons/mine/inspect")).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/lessons/mine").header("X-Forwarded-For", "203.0.113.42"))
            .andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
        mockMvc.perform(post("/api/v1/lessons/mine/id/cancel")).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/auth/login")).andExpect(status().isOk());
    }

    @Test
    void allowsRequestsWithinLimitThenReturns429WithRetryAfter() throws Exception {
        // Request 1: OK
        mockMvc.perform(get("/api/v1/test/limited"))
            .andExpect(status().isOk());

        // Request 2: OK
        mockMvc.perform(get("/api/v1/test/limited"))
            .andExpect(status().isOk());

        // Request 3: Exceeded -> 429
        mockMvc.perform(get("/api/v1/test/limited"))
            .andExpect(status().isTooManyRequests())
            .andExpect(content().contentTypeCompatibleWith("application/problem+json"))
            .andExpect(header().exists("Retry-After"))
            .andExpect(jsonPath("$.type").value("urn:lyreo:problem:rate-limited"))
            .andExpect(jsonPath("$.title").value("Rate limit exceeded"))
            .andExpect(jsonPath("$.status").value(429))
            .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
            .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("Too many requests. Please try again in ")))
            .andExpect(jsonPath("$.correlationId").isString())
            .andExpect(jsonPath("$.properties").doesNotExist());
    }
}
