package com.lyreo.gamification.application;

import com.lyreo.contracts.errors.IdempotencyConflictException;
import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.gamification.application.port.DiamondLedger;
import com.lyreo.gamification.application.port.ShopRepository;
import com.lyreo.gamification.application.port.ShopRepository.Kind;
import com.lyreo.gamification.application.port.ShopRepository.Purchase;
import com.lyreo.gamification.domain.DiamondTransaction;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.springframework.transaction.annotation.Transactional;

public class ShopService {
    private final ShopRepository shop;
    private final DiamondLedger ledger;

    public ShopService(ShopRepository shop, DiamondLedger ledger) {
        this.shop = shop;
        this.ledger = ledger;
    }

    @Transactional
    public Purchase purchase(UUID learner, UUID itemId, int quantity, int expectedPrice, UUID key) {
        // Serialize retries before looking up receipts, even when two requests name different items.
        shop.lockBuyer(learner);
        var previous = shop.receipt(learner, key);
        if (previous.isPresent()) {
            Purchase receipt = previous.get();
            if (!receipt.itemId().equals(itemId) || receipt.quantity() != quantity || receipt.unitPrice() != expectedPrice) {
                throw new IdempotencyConflictException("Purchase details changed", key.toString());
            }
            return receipt;
        }
        var item = shop.lockSale(learner, itemId);
        if (item.priceDiamonds() != expectedPrice || quantity < 1 || quantity > 100
            || (item.stock() != null && item.stock() < quantity)) {
            throw new StateConflictException("Price or availability changed");
        }
        var owned = shop.inventory(learner);
        if (item.kind() != Kind.CONSUMABLE && (quantity != 1 || owned.stream().anyMatch(i ->
            i.id().equals(itemId) || (item.kind() == Kind.RENTAL && i.sku().equals("theme-ocean"))))) {
            throw new StateConflictException("Theme already owned or invalid quantity");
        }
        int total = Math.multiplyExact(expectedPrice, quantity);
        UUID id = UUID.randomUUID();
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        ledger.appendCheckingNonNegative(new DiamondTransaction(UUID.randomUUID(), learner,
            DiamondTransaction.Type.PURCHASE, -total, "shop:" + id, "SHOP_PURCHASE", id, now, item.name(), "shop-v1"));
        Purchase receipt = new Purchase(id, learner, itemId, quantity, expectedPrice, total, ledger.balance(learner), now);
        shop.grant(receipt, key);
        return receipt;
    }
}
