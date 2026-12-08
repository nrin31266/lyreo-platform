package com.lyreo.grammar.api;

import com.lyreo.assessment.api.AssessmentSessions;
import com.lyreo.contracts.errors.RequestValidationException;
import com.lyreo.grammar.application.PublishedGrammarCatalogs;
import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.platform.content.CatalogPage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/grammar")
public class GrammarCatalogController {
    private final PublishedGrammarCatalogs catalogs;private final AppUserProvisioningService users;
    public GrammarCatalogController(PublishedGrammarCatalogs catalogs,AppUserProvisioningService users) {this.catalogs=catalogs;this.users=users;}
    public record Start(
        @Min(1) @Max(50) Integer limit,
        @Size(max = 50) List<@NotNull UUID> itemIds,
        @Size(max = 50) List<@NotNull UUID> subtopicIds,
        String mode
    ) {
        public Start(Integer limit, List<UUID> itemIds) {
            this(limit, itemIds, null, null);
        }

        public Start(Integer limit, List<UUID> itemIds, List<UUID> subtopicIds) {
            this(limit, itemIds, subtopicIds, null);
        }
    }
    private UUID learner(Jwt jwt) {return users.provision(jwt.getSubject(),jwt.getClaimAsString("email")).id();}

    @GetMapping("/catalogs/{kind}")
    public List<PublishedGrammarCatalogs.Catalog> list(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable String kind,
        @RequestParam(required = false) UUID parentId,
        @RequestParam(defaultValue = "0") @Min(0) @Max(100000) int page,
        @RequestParam(defaultValue = "30") @Min(1) @Max(100) int size
    ) {
        return catalogs.list(learner(jwt), kind, parentId, page, size);
    }

    @GetMapping("/catalogs/{kind}/page")
    public CatalogPage<PublishedGrammarCatalogs.Catalog> page(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable String kind,
        @RequestParam(required = false) UUID parentId,
        @RequestParam(defaultValue = "0") @Min(0) @Max(100000) int page,
        @RequestParam(defaultValue = "30") @Min(1) @Max(100) int size
    ) {
        return catalogs.page(learner(jwt), kind, parentId, page, size);
    }

    @GetMapping("/catalogs/{kind}/{id}")
    public PublishedGrammarCatalogs.Catalog detail(@AuthenticationPrincipal Jwt jwt,@PathVariable String kind,@PathVariable UUID id) {
        return catalogs.detail(learner(jwt),kind,id);
    }

    @PostMapping("/catalogs/{kind}/{id}/sessions")
    public ResponseEntity<AssessmentSessions.View> start(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable String kind,
        @PathVariable UUID id,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody(required = false) Start input
    ) {
        Start effective = input == null ? new Start(10, null, null, null) : input;
        int limit = effective.limit() == null ? 10 : effective.limit();
        boolean hasSubtopics = effective.subtopicIds() != null && !effective.subtopicIds().isEmpty();
        boolean hasMode = effective.mode() != null && !effective.mode().isBlank();
        boolean hasIdempotencyKey = idempotencyKey != null && !idempotencyKey.isBlank();
        AssessmentSessions.View session;
        if (hasMode) {
            session = catalogs.start(
                learner(jwt),
                kind,
                id,
                limit,
                effective.itemIds(),
                hasSubtopics ? effective.subtopicIds() : null,
                hasIdempotencyKey ? idempotencyKey : null,
                effective.mode()
            );
        } else if (hasSubtopics) {
            session = hasIdempotencyKey
                ? catalogs.start(learner(jwt), kind, id, limit, effective.itemIds(), effective.subtopicIds(), idempotencyKey)
                : catalogs.start(learner(jwt), kind, id, limit, effective.itemIds(), effective.subtopicIds());
        } else {
            session = hasIdempotencyKey
                ? catalogs.start(learner(jwt), kind, id, limit, effective.itemIds(), idempotencyKey)
                : catalogs.start(learner(jwt), kind, id, limit, effective.itemIds());
        }
        return ResponseEntity.created(URI.create("/api/v1/assessment-sessions/" + session.id())).body(session);
    }

    @GetMapping("/difficulty-levels")
    public List<PublishedGrammarCatalogs.DifficultyLevel> difficultyLevels(@AuthenticationPrincipal Jwt jwt) {
        learner(jwt);
        return catalogs.listDifficultyLevels();
    }

    @GetMapping("/difficulty-levels/{level}")
    public PublishedGrammarCatalogs.DifficultyLevel difficultyLevelDetail(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable int level
    ) {
        learner(jwt);
        return catalogs.difficultyLevelDetail(level);
    }

    @PostMapping("/difficulty-levels/{level}/sessions")
    public ResponseEntity<AssessmentSessions.View> startDifficulty(
        @AuthenticationPrincipal Jwt jwt,
        @PathVariable int level,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
        @Valid @RequestBody(required = false) Start input
    ) {
        if (input != null && input.subtopicIds() != null && !input.subtopicIds().isEmpty()) {
            throw new RequestValidationException("Difficulty catalogs do not support subtopicIds");
        }
        Start effective = input == null ? new Start(10, null, null, null) : input;
        int limit = effective.limit() == null ? 10 : effective.limit();
        var session = (effective.mode() != null && !effective.mode().isBlank())
            ? catalogs.startDifficulty(learner(jwt), level, limit, effective.itemIds(), idempotencyKey, effective.mode())
            : catalogs.startDifficulty(learner(jwt), level, limit, effective.itemIds(), idempotencyKey);
        return ResponseEntity.created(URI.create("/api/v1/assessment-sessions/" + session.id())).body(session);
    }
}
