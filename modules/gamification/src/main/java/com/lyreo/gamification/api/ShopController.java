package com.lyreo.gamification.api;

import com.lyreo.gamification.application.ShopService;
import com.lyreo.gamification.application.port.ShopRepository;
import com.lyreo.identity.application.AppUserProvisioningService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@Validated
@RestController
@RequestMapping("/api/v1/gamification/shop")
public class ShopController {
    private final ShopService service;
    private final ShopRepository shop;
    private final AppUserProvisioningService users;

    public ShopController(ShopService service, ShopRepository shop, AppUserProvisioningService users) {
        this.service = service;
        this.shop = shop;
        this.users = users;
    }

    private UUID learner(Jwt jwt) {
        return users.provision(jwt.getSubject(), jwt.getClaimAsString("email")).id();
    }

    @GetMapping
    public List<ShopRepository.Item> catalog(@AuthenticationPrincipal Jwt jwt) {
        return shop.catalog(learner(jwt));
    }

    @GetMapping("/inventory")
    public List<ShopRepository.Owned> inventory(@AuthenticationPrincipal Jwt jwt) {
        return shop.inventory(learner(jwt));
    }

    @GetMapping("/purchases")
    public List<ShopRepository.Purchase> history(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="0") @Min(0) int page) {
        return shop.history(learner(jwt), null, page);
    }

    @PutMapping("/{itemId}/favorite")
    public void favorite(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID itemId, @RequestParam boolean favorite) {
        shop.favorite(learner(jwt), itemId, favorite);
    }

    @PostMapping("/{itemId}/purchase")
    public ShopRepository.Purchase purchase(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID itemId,
            @RequestParam(defaultValue="1") @Min(1) @Max(100) int quantity,
            @RequestParam @Min(1) int expectedPrice, @RequestHeader("Idempotency-Key") UUID key) {
        return service.purchase(learner(jwt), itemId, quantity, expectedPrice, key);
    }
}
