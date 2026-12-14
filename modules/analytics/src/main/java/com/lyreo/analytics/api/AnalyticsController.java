package com.lyreo.analytics.api;

import com.lyreo.analytics.application.AnalyticsService;
import com.lyreo.analytics.domain.AnalyticsOverview;
import com.lyreo.identity.application.AppUserProvisioningService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {
    private final AnalyticsService analytics;
    private final AppUserProvisioningService users;

    public AnalyticsController(
        AnalyticsService analytics,
        AppUserProvisioningService users
    ) {
        this.analytics = analytics;
        this.users = users;
    }

    @GetMapping("/overview")
    public AnalyticsOverview overview(@AuthenticationPrincipal Jwt jwt) {
        return analytics.overview(learnerId(jwt));
    }

    @PostMapping("/study-time")
    public StudyTimeResponse recordStudyTime(
        @AuthenticationPrincipal Jwt jwt,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody StudyTimeRequest request
    ) {
        var result = analytics.recordStudyTime(learnerId(jwt), request.deltaSeconds(), idempotencyKey);
        return new StudyTimeResponse(result.activityDate(), result.todayStudySeconds());
    }

    private UUID learnerId(Jwt jwt) {
        return users.provision(jwt.getSubject(), jwt.getClaimAsString("email")).id();
    }

    public record StudyTimeRequest(@Min(1) @Max(300) int deltaSeconds) {}

    public record StudyTimeResponse(LocalDate activityDate, long todayStudySeconds) {}
}
