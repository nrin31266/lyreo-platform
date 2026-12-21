package com.lyreo.gamification.application.port;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ShopRepository {
    enum Kind { THEME, CONSUMABLE, RENTAL }
    record Item(UUID id, String sku, String name, Kind kind, int priceDiamonds, Integer stock,
                Instant endsAt, boolean favorite) {}
    record Owned(UUID id, String sku, String name, Kind kind, int quantity, Instant expiresAt) {}
    record Purchase(UUID id, UUID learnerId, UUID itemId, int quantity, int unitPrice,
                    int totalPrice, int balanceAfter, Instant purchasedAt) {}
    record Sale(int priceDiamonds, boolean active, Instant startsAt, Instant endsAt, Integer stock, long revision) {}
    record Listing(UUID id, String sku, String name, Kind kind, Sale sale, long sold, long spent, long held) {}
    record Change(String actor, UUID itemId, Instant occurredAt, String beforeSale, String afterSale) {}

    List<Item> catalog(UUID learner);
    List<Owned> inventory(UUID learner);
    void favorite(UUID learner, UUID item, boolean favorite);
    void lockBuyer(UUID learner);
    Optional<Purchase> receipt(UUID learner, UUID key);
    Item lockSale(UUID learner, UUID item);
    void grant(Purchase purchase, UUID key);
    List<Purchase> history(UUID learner, UUID item, int page);
    List<Listing> listings();
    void update(UUID id, Sale sale, String actor);
    List<Change> changes();
}
