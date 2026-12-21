package com.lyreo.vocabulary.api;

import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.vocabulary.application.NotebookService;
import com.lyreo.vocabulary.application.port.NotebookRepository;
import com.lyreo.vocabulary.application.port.NotebookRepository.Draft;
import com.lyreo.vocabulary.application.port.NotebookRepository.Kind;
import com.lyreo.vocabulary.application.port.NotebookRepository.Revision;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/vocabulary/notebook")
public class NotebookController {
    private final AppUserProvisioningService users;
    private final NotebookRepository repository;
    private final NotebookService service;

    public NotebookController(AppUserProvisioningService users, NotebookRepository repository, NotebookService service) {
        this.users = users;
        this.repository = repository;
        this.service = service;
    }

    @GetMapping
    public List<Revision> read(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) UUID entry,
            @RequestParam(defaultValue = "") @Size(max = 120) String search,
            @RequestParam(defaultValue = "0") @Min(0) @Max(100000) int page) {
        return repository.read(learner(jwt), entry, search, page);
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void save(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestBody @Valid SaveNote note) {
        service.save(learner(jwt), id, note.expectedVersion(), new Draft(note.kind(), note.title(),
            note.folder(), note.tags(), note.source(), note.body()));
    }

    private UUID learner(Jwt jwt) {
        return users.provision(jwt.getSubject(), jwt.getClaimAsString("email")).id();
    }

    public record SaveNote(
        @NotNull @Min(0) @Max(2147483646) Integer expectedVersion,
        @NotNull Kind kind,
        @NotBlank @Size(max = 160) String title,
        @NotNull @Size(max = 80) String folder,
        @NotNull @Size(max = 300) String tags,
        @NotNull @Size(max = 300)
        @Pattern(regexp = "^$|^/(?:lessons/[a-fA-F0-9-]+/activities/[a-fA-F0-9-]+(?:[?]at=[0-9]+)?|grammar[?]session=[a-fA-F0-9-]+|toeic[?]review=[a-fA-F0-9-]+|dictionary[?](?:entryId|headwordId)=[a-fA-F0-9-]+(?:&senseId=[a-fA-F0-9-]+)?(?:&mode=en-(?:vi|en))?)(?:#q[0-9]+)?$")
        String source,
        @NotBlank @Size(max = 20000) String body
    ) {}
}
