package com.lyreo.lesson.api;

import com.lyreo.contracts.errors.ResourceNotFoundException;
import com.lyreo.contracts.errors.ServiceUnavailableException;
import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.lesson.application.build.SourceMaterializationException;
import com.lyreo.lesson.application.port.AuthoringSourcePort;
import com.lyreo.lesson.application.port.CommunityLessons;
import com.lyreo.lesson.application.port.PersonalLessonProgressFeed;
import jakarta.annotation.PreDestroy;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.net.URI;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1")
public class CommunityLessonController {
    private static final Set<String> TERMINAL_STATES = Set.of("READY", "FAILED");
    private final CommunityLessons lessons;
    private final AuthoringSourcePort source;
    private final AppUserProvisioningService users;
    private final PersonalLessonProgressFeed progressStream;
    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(
        runnable -> {
            var thread = new Thread(runnable, "personal-lesson-sse-heartbeat");
            thread.setDaemon(true);
            return thread;
        });

    public CommunityLessonController(
        CommunityLessons lessons,
        AuthoringSourcePort source,
        AppUserProvisioningService users,
        PersonalLessonProgressFeed progressStream
    ) {
        this.lessons = lessons;
        this.source = source;
        this.users = users;
        this.progressStream = progressStream;
    }

    @PreDestroy
    public void close() {
        heartbeat.shutdownNow();
    }

    private UUID user(Jwt jwt) {return users.provision(jwt.getSubject(),jwt.getClaimAsString("email")).id();}

    @GetMapping("/lessons/mine")
    public CommunityLessons.Library library(@AuthenticationPrincipal Jwt jwt,
        @RequestParam(defaultValue="") @Size(max=2048) String link) {
        return lessons.library(user(jwt),link);
    }

    @GetMapping("/lessons/mine/organization")
    public CommunityLessons.Organization organization(@AuthenticationPrincipal Jwt jwt) {
        return lessons.organization(user(jwt));
    }

    @PutMapping("/lessons/mine/organization")
    public CommunityLessons.Organization organize(@AuthenticationPrincipal Jwt jwt,
        @RequestBody CommunityLessons.Organization request) {
        return lessons.organize(user(jwt), request);
    }

    @GetMapping("/lessons/mine/{id}")
    public CommunityLessons.Entry status(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return lessons.status(user(jwt), id);
    }

    @GetMapping(path = "/lessons/mine/{id}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        UUID userId = user(jwt);
        CommunityLessons.Entry initial = lessons.status(userId, id);
        SseEmitter emitter = new SseEmitter(0L);
        try {
            emitter.send(SseEmitter.event().name("lesson-progress").data(initial));
        } catch (IOException failure) {
            emitter.completeWithError(failure);
            return emitter;
        }
        if (TERMINAL_STATES.contains(initial.state())) {
            emitter.complete();
            return emitter;
        }
        AtomicBoolean closed = new AtomicBoolean();
        AtomicReference<CommunityLessons.Entry> lastSent = new AtomicReference<>(initial);
        AtomicReference<AutoCloseable> subscription = new AtomicReference<>();
        AtomicReference<ScheduledFuture<?>> pulse = new AtomicReference<>();
        Runnable cleanup = () -> {
            if (!closed.compareAndSet(false, true)) return;
            var sub = subscription.get();
            if (sub != null) {
                try { sub.close(); } catch (Exception ignored) {}
            }
            var future = pulse.get();
            if (future != null) future.cancel(false);
        };
        subscription.set(progressStream.subscribe(event -> {
            if (closed.get()) return;
            try {
                CommunityLessons.Entry next = lessons.status(userId, id);
                CommunityLessons.Entry prev = lastSent.get();
                if (!sameSnapshot(prev, next)) {
                    lastSent.set(next);
                    emitter.send(SseEmitter.event().name("lesson-progress").data(next));
                }
                if (TERMINAL_STATES.contains(next.state())) {
                    cleanup.run();
                    emitter.complete();
                }
            } catch (ResourceNotFoundException | IOException | IllegalStateException failure) {
                // Cancellation can revoke access after the initial event has committed the response.
                cleanup.run();
                emitter.complete();
            } catch (RuntimeException failure) {
                cleanup.run();
                emitter.completeWithError(failure);
            }
        }));
        if (closed.get()) {
            try { subscription.get().close(); } catch (Exception ignored) {}
            return emitter;
        }
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(error -> cleanup.run());
        pulse.set(heartbeat.scheduleAtFixedRate(() -> {
            if (closed.get()) return;
            try { emitter.send(SseEmitter.event().comment("heartbeat")); }
            catch (IOException | IllegalStateException failure) { cleanup.run(); emitter.complete(); }
        }, 15, 15, TimeUnit.SECONDS));
        if (closed.get()) pulse.get().cancel(false);
        return emitter;
    }

    private static boolean sameSnapshot(CommunityLessons.Entry a, CommunityLessons.Entry b) {
        return Objects.equals(a.state(), b.state())
            && Objects.equals(a.operation(), b.operation())
            && Objects.equals(a.step(), b.step())
            && a.progress() == b.progress()
            && Objects.equals(a.error(), b.error())
            && Objects.equals(a.jobId(), b.jobId());
    }

    public record Link(@NotBlank @Size(max=2048) String link) {}
    public record Create(@NotBlank @Size(max=2048) String link,@Min(0) long startMs,@Positive long endMs) {}
    public record Selection(UUID id) {}

    @PostMapping("/lessons/mine/inspect")
    public AuthoringSourcePort.SourceInfo inspect(@Valid @RequestBody Link request) {
        try {return source.inspect(request.link());}
        catch(SourceMaterializationException failure) {
            throw new ServiceUnavailableException("YOUTUBE_UNAVAILABLE","Could not inspect video",failure);
        }
    }

    @PostMapping("/lessons/mine")
    public ResponseEntity<Selection> submit(@AuthenticationPrincipal Jwt jwt,@Valid @RequestBody Create request) {
        var id=lessons.submit(user(jwt),inspect(new Link(request.link())),request.startMs(),request.endMs());
        return ResponseEntity.accepted().location(URI.create("/api/v1/lessons/mine")).body(new Selection(id));
    }

    @PostMapping("/lessons/{id}/sentences/{sentence}/report")
    public Selection report(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id,@PathVariable UUID sentence) {
        lessons.report(user(jwt),id,sentence);
        return new Selection(sentence);
    }

    @PostMapping("/lessons/mine/{id}/save")
    public Selection save(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id) {
        lessons.save(user(jwt),id);
        return new Selection(id);
    }

    @DeleteMapping("/lessons/mine/{id}/save")
    public void unsave(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id) {
        lessons.unsave(user(jwt),id);
    }

    @DeleteMapping("/lessons/mine/{id}")
    public ResponseEntity<Void> remove(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id) {
        lessons.remove(user(jwt),id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/lessons/mine/{id}/cancel")
    public void cancel(@AuthenticationPrincipal Jwt jwt,@PathVariable UUID id) {lessons.cancel(user(jwt),id);}

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/admin/community-lessons")
    public java.util.List<CommunityLessons.Review> reviews(@RequestParam(defaultValue="0") @Min(0) @Max(100000) int page,
        @RequestParam(defaultValue="") @Size(max=120) String video,
        @RequestParam(defaultValue="ALL") @Size(max=20) String filter,
        @RequestParam(defaultValue="PRIORITY") @Size(max=20) String sort) {
        return lessons.reviews(page,video,filter,sort);
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PostMapping("/admin/community-lessons/{id}/review")
    public Selection review(@AuthenticationPrincipal Jwt jwt,
        @PathVariable UUID id,
        @RequestParam(defaultValue="false") boolean reject,
        @RequestParam(defaultValue="false") boolean publish) {
        return new Selection(lessons.review(id,reject,publish,user(jwt)));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/admin/community-lessons/limits")
    public CommunityLessons.Limits limits() {return lessons.limits();}

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/admin/community-lessons/limits")
    public CommunityLessons.Limits configure(@RequestBody CommunityLessons.Limits limits) {
        lessons.configure(limits);
        return limits;
    }
}
