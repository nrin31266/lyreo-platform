package com.lyreo.gamification.api;

import com.lyreo.gamification.application.port.ShopRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@Validated
@RestController
@RequestMapping("/api/v1/admin/gamification/shop")
@PreAuthorize("hasRole('ADMIN')")
public class AdminShopController {
    private final ShopRepository shop;
    public AdminShopController(ShopRepository shop) { this.shop = shop; }

    public record Update(@Min(1) @Max(1000000) int priceDiamonds, @NotNull Boolean active,
                         Instant startsAt, Instant endsAt, @Min(0) Integer stock, @NotNull @Min(0) Long revision) {
        @AssertTrue public boolean isWindowValid() {
            return startsAt == null || endsAt == null || startsAt.isBefore(endsAt);
        }
    }

    @GetMapping
    public List<ShopRepository.Listing> catalog() { return shop.listings(); }

    @PutMapping("/{id}")
    public void update(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody Update input) {
        shop.update(id, new ShopRepository.Sale(input.priceDiamonds(), input.active(), input.startsAt(),
            input.endsAt(), input.stock(), input.revision()), jwt.getSubject());
    }

    @GetMapping("/purchases")
    public List<ShopRepository.Purchase> history(@RequestParam(required=false) UUID learnerId,
            @RequestParam(required=false) UUID itemId, @RequestParam(defaultValue="0") @Min(0) int page) {
        return shop.history(learnerId, itemId, page);
    }

    @GetMapping("/audit")
    public List<ShopRepository.Change> changes() { return shop.changes(); }
}
