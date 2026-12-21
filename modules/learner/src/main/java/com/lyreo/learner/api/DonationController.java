package com.lyreo.learner.api;

import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.learner.application.DonationService;
import com.lyreo.learner.domain.DonationSettings;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class DonationController {
    private final AppUserProvisioningService users;
    private final DonationService service;

    public DonationController(AppUserProvisioningService users, DonationService service) {
        this.users = users;
        this.service = service;
    }

    @GetMapping("/public/donation")
    public ResponseEntity<DonationService.Publication> publication() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.publication());
    }

    @GetMapping("/admin/donation")
    public DonationSettings settings() {
        return service.settings();
    }

    public record Edit(@NotNull @PositiveOrZero Long revision, @NotNull Boolean enabled,
                       @NotNull @Size(max = 500) String purpose, @NotNull @Size(max = 512) String url) {
        @AssertTrue
        public boolean isValidPublication() {
            if (purpose == null || url == null || enabled == null) return false;
            if (enabled && (purpose.isBlank() || url.isBlank())) return false;
            return url.isBlank() || DonationSettings.validDestination(url.strip());
        }
    }

    @PutMapping("/admin/donation")
    public DonationSettings save(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Edit edit) {
        var editor = users.provision(jwt.getSubject(), jwt.getClaimAsString("email"));
        return service.save(editor.id(), new DonationSettings(
            edit.revision(), edit.enabled(), edit.purpose().strip(), edit.url().strip()));
    }
}
