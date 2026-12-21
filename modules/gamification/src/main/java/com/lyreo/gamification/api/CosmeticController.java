package com.lyreo.gamification.api;

import com.lyreo.gamification.application.CosmeticService;
import com.lyreo.gamification.domain.CosmeticState;
import com.lyreo.identity.application.AppUserProvisioningService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/v1/gamification/cosmetics")
public class CosmeticController {
    private final CosmeticService cosmetics;
    private final AppUserProvisioningService users;

    public CosmeticController(CosmeticService cosmetics, AppUserProvisioningService users) {
        this.cosmetics = cosmetics;
        this.users = users;
    }

    @GetMapping
    public CosmeticState read(@AuthenticationPrincipal Jwt jwt) { return cosmetics.read(learner(jwt)); }

    @PutMapping("/theme")
    public CosmeticState equip(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody EquipRequest request) {
        return cosmetics.equip(learner(jwt), request.theme());
    }

    @PutMapping("/appearance")
    public CosmeticState appearance(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AppearanceRequest request) {
        return cosmetics.saveAppearance(learner(jwt), request.toDomain());
    }

    @PutMapping("/favorites/{id}")
    public CosmeticState favorite(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @Valid @RequestBody FavoriteRequest request) {
        return cosmetics.saveFavorite(learner(jwt), id, request.name().strip(), request.appearance().toDomain());
    }

    @DeleteMapping("/favorites/{id}")
    public CosmeticState deleteFavorite(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return cosmetics.removeFavorite(learner(jwt), id);
    }

    @PostMapping("/trial")
    public CosmeticState useTrial(@AuthenticationPrincipal Jwt jwt,
        @RequestHeader("Idempotency-Key") @NotBlank @Size(max = 128) String key) {
        return cosmetics.useTrial(learner(jwt), key);
    }

    private UUID learner(Jwt jwt) { return users.provision(jwt.getSubject(), jwt.getClaimAsString("email")).id(); }

    public record EquipRequest(@NotNull CosmeticState.Theme theme) {}
    public record AppearanceRequest(@NotNull CosmeticState.Theme theme, @NotNull CosmeticState.Decoration frame,
        @NotNull CosmeticState.Decoration banner, @NotNull CosmeticState.Decoration sticker, @NotNull CosmeticState.Decoration title,
        @NotNull CosmeticState.Sound sound) {
        CosmeticState.Appearance toDomain() { return new CosmeticState.Appearance(theme, frame, banner, sticker, title, sound); }
    }
    public record FavoriteRequest(@NotBlank @Size(max = 60) String name, @Valid @NotNull AppearanceRequest appearance) {}
}
