package com.lyreo.learner.api;

import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.learner.application.FeedbackService;
import com.lyreo.learner.domain.Feedback;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1")
public class FeedbackController {
    private final AppUserProvisioningService users;
    private final FeedbackService feedback;

    public FeedbackController(AppUserProvisioningService users, FeedbackService feedback) {
        this.users = users;
        this.feedback = feedback;
    }

    private static final String CATEGORY = "BUG|SUGGESTION|RATING";
    private static final String DIFFICULTY = "EASY|RIGHT|HARD";

    public record Submission(@NotBlank @Pattern(regexp = CATEGORY) String category,
                             @NotBlank @Size(max = 2000) String message,
                             @Pattern(regexp = "SYSTEM|LESSON|SENTENCE|VOCABULARY|GRAMMAR|TOEIC|CURRICULUM|SHOP") String sourceType,
                             UUID sourceId, @PositiveOrZero Long sourceRevision,
                             @Pattern(regexp = "TEXT|TRANSLATION|TIMING|AUDIO|SCORE|OTHER") String flag,
                             @Min(1) @Max(5) Integer stars, @Pattern(regexp = DIFFICULTY) String difficulty) {
        @AssertTrue
        public boolean isConsistent() {
            boolean system = sourceType == null || sourceType.equals("SYSTEM");
            return system == (sourceId == null) && (!system || sourceRevision == null)
                && (flag == null || "BUG".equals(category))
                && ("RATING".equals(category) ? stars != null && difficulty != null : stars == null && difficulty == null);
        }
    }

    public record Edit(@NotNull @PositiveOrZero Long revision, @NotBlank @Size(max = 2000) String message,
                       @Min(1) @Max(5) Integer stars, @Pattern(regexp = DIFFICULTY) String difficulty) {
        @AssertTrue
        public boolean isConsistent() {
            return (stars == null) == (difficulty == null);
        }
    }

    public record Resolution(@NotBlank @Size(max = 2000) String reply, @PositiveOrZero long revision) {}

    @PostMapping(value = "/learner/feedback", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Feedback submit(@AuthenticationPrincipal Jwt jwt, @RequestHeader("Idempotency-Key") UUID key,
                           @Valid @RequestBody Submission input) {
        return feedback.submit(user(jwt), key, submission(input), null);
    }

    @PostMapping(value = "/learner/feedback", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Feedback submitImage(@AuthenticationPrincipal Jwt jwt, @RequestHeader("Idempotency-Key") UUID key,
                                @Valid @RequestPart("feedback") Submission input,
                                @RequestPart("image") MultipartFile image) {
        return feedback.submit(user(jwt), key, submission(input), FeedbackImage.normalize(image));
    }

    @GetMapping(value = "/learner/feedback/{id}/image", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> image(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return png(feedback.image(user(jwt), id));
    }

    @GetMapping(value = "/admin/feedback/{id}/image", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> adminImage(@PathVariable UUID id) {
        return png(feedback.adminImage(id));
    }

    private ResponseEntity<byte[]> png(byte[] image) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_PNG).body(image);
    }

    private Feedback.Submission submission(Submission input) {
        return new Feedback.Submission(input.category(), input.message().strip(),
            input.sourceType() == null ? "SYSTEM" : input.sourceType(), input.sourceId(), input.sourceRevision(),
            input.flag(), input.stars(), input.difficulty());
    }

    @GetMapping("/learner/feedback")
    public List<Feedback> history(@AuthenticationPrincipal Jwt jwt) {
        return feedback.history(user(jwt));
    }

    @GetMapping("/learner/feedback/{id}")
    public Feedback find(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return feedback.find(user(jwt), id);
    }

    @PutMapping("/learner/feedback/{id}")
    public Feedback edit(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @Valid @RequestBody Edit input) {
        return feedback.edit(user(jwt), id, input.revision(), input.message(), input.stars(), input.difficulty());
    }

    @GetMapping("/admin/feedback")
    public List<Feedback> queue(@RequestParam(required = false) @Pattern(regexp = CATEGORY) String category) {
        return feedback.queue(category);
    }

    @PostMapping("/admin/feedback/{id}/close")
    public Feedback close(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
                          @Valid @RequestBody Resolution input) {
        return feedback.close(id, user(jwt), input.reply(), input.revision());
    }

    private UUID user(Jwt jwt) {
        return users.provision(jwt.getSubject(), jwt.getClaimAsString("email")).id();
    }
}
