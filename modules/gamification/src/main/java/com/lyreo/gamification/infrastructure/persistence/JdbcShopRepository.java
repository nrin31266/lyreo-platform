package com.lyreo.gamification.infrastructure.persistence;

import com.lyreo.contracts.errors.StateConflictException;
import com.lyreo.gamification.application.port.ShopRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

public class JdbcShopRepository implements ShopRepository {
    private final JdbcTemplate jdbc;
    private static final String AVAILABLE = """
        SELECT i.*, EXISTS (SELECT FROM shop_favorite f WHERE f.learner_id=? AND f.item_id=i.id) AS favorite
        FROM shop_item i WHERE i.active AND (starts_at IS NULL OR starts_at <= clock_timestamp())
        AND (ends_at IS NULL OR ends_at > clock_timestamp())
        """;

    public JdbcShopRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    private static Instant time(ResultSet row, String field) throws SQLException {
        Timestamp value = row.getTimestamp(field);
        return value == null ? null : value.toInstant();
    }

    private static Item item(ResultSet r, int n) throws SQLException {
        return new Item(r.getObject("id", UUID.class), r.getString("sku"), r.getString("name"),
            Kind.valueOf(r.getString("item_kind")), r.getInt("price_diamonds"), r.getObject("stock", Integer.class),
            time(r, "ends_at"), r.getBoolean("favorite"));
    }

    private static Purchase purchase(ResultSet r, int n) throws SQLException {
        return new Purchase(r.getObject("id", UUID.class), r.getObject("learner_id", UUID.class),
            r.getObject("item_id", UUID.class), r.getInt("quantity"), r.getInt("unit_price"), r.getInt("total_price"),
            r.getInt("balance_after"), time(r, "purchased_at"));
    }

    public List<Item> catalog(UUID learner) {
        return jdbc.query(AVAILABLE + " ORDER BY price_diamonds, sku", JdbcShopRepository::item, learner);
    }

    public List<Owned> inventory(UUID learner) {
        return jdbc.query("""
            SELECT s.*, i.quantity, i.expires_at FROM learner_inventory i JOIN shop_item s ON s.id=i.item_id
            WHERE learner_id=? AND (expires_at IS NULL OR expires_at > clock_timestamp()) ORDER BY s.sku
            """, (r,n) -> new Owned(r.getObject("id", UUID.class), r.getString("sku"), r.getString("name"),
                Kind.valueOf(r.getString("item_kind")), r.getInt("quantity"), time(r, "expires_at")), learner);
    }

    public void favorite(UUID learner, UUID item, boolean favorite) {
        if (favorite) {
            jdbc.update("""
                INSERT INTO shop_favorite SELECT ?,id FROM shop_item WHERE id=? AND active ON CONFLICT DO NOTHING
                """, learner, item);
        } else {
            jdbc.update("DELETE FROM shop_favorite WHERE learner_id=? AND item_id=?", learner, item);
        }
    }

    public void lockBuyer(UUID learner) {
        jdbc.update("INSERT INTO learner_cosmetic (learner_id) VALUES (?) ON CONFLICT DO NOTHING", learner);
        jdbc.queryForObject("SELECT learner_id FROM learner_cosmetic WHERE learner_id=? FOR UPDATE", UUID.class, learner);
    }

    public Optional<Purchase> receipt(UUID learner, UUID key) {
        return jdbc.query("SELECT * FROM shop_purchase WHERE learner_id=? AND idempotency_key=?",
            JdbcShopRepository::purchase, learner, key).stream().findFirst();
    }

    public Item lockSale(UUID learner, UUID item) {
        return jdbc.query(AVAILABLE + " AND i.id=? FOR UPDATE OF i", JdbcShopRepository::item, learner, item)
            .stream().findFirst().orElseThrow(() -> new StateConflictException("Sale unavailable"));
    }

    public void grant(Purchase p, UUID key) {
        if (jdbc.update("""
            UPDATE shop_item SET stock=stock-?, revision=revision+1
            WHERE id=? AND (ends_at IS NULL OR ends_at>clock_timestamp()) AND (stock IS NULL OR stock>=?)
            """, p.quantity(), p.itemId(), p.quantity()) != 1) {
            throw new StateConflictException("Sale ended or out of stock");
        }
        jdbc.update("""
            INSERT INTO shop_purchase(id,learner_id,item_id,quantity,unit_price,total_price,balance_after,idempotency_key,purchased_at)
            VALUES (?,?,?,?,?,?,?,?,?)
            """, p.id(), p.learnerId(), p.itemId(), p.quantity(), p.unitPrice(), p.totalPrice(),
            p.balanceAfter(), key, Timestamp.from(p.purchasedAt()));
        jdbc.update("""
            INSERT INTO learner_inventory(learner_id,item_id,quantity,expires_at)
            SELECT ?,id,?,CASE WHEN item_kind='RENTAL' THEN clock_timestamp()+interval '24 hours' END
            FROM shop_item WHERE id=?
            ON CONFLICT (learner_id,item_id) DO UPDATE SET
                quantity=CASE WHEN excluded.expires_at IS NULL THEN learner_inventory.quantity+excluded.quantity ELSE 1 END,
                acquired_at=excluded.acquired_at, expires_at=excluded.expires_at
            """, p.learnerId(), p.quantity(), p.itemId());
    }

    public List<Purchase> history(UUID learner, UUID item, int page) {
        return jdbc.query("""
            SELECT * FROM shop_purchase WHERE learner_id=coalesce(?::uuid,learner_id) AND item_id=coalesce(?::uuid,item_id)
            ORDER BY purchased_at DESC,id DESC LIMIT 50 OFFSET ?
            """, JdbcShopRepository::purchase, learner, item, page * 50L);
    }

    public List<Listing> listings() {
        return jdbc.query("""
            SELECT s.*,p.sold,p.spent,h.held FROM shop_item s LEFT JOIN
            (SELECT item_id,sum(quantity) sold,sum(total_price) spent FROM shop_purchase GROUP BY item_id) p ON p.item_id=s.id
            LEFT JOIN (SELECT item_id,sum(quantity) held FROM learner_inventory
                WHERE expires_at IS NULL OR expires_at>now() GROUP BY item_id) h ON h.item_id=s.id ORDER BY s.sku
            """, (r,n) -> new Listing(r.getObject("id", UUID.class), r.getString("sku"), r.getString("name"),
                Kind.valueOf(r.getString("item_kind")), new Sale(r.getInt("price_diamonds"), r.getBoolean("active"),
                time(r, "starts_at"), time(r, "ends_at"), r.getObject("stock", Integer.class), r.getLong("revision")),
                r.getLong("sold"), r.getLong("spent"), r.getLong("held")));
    }

    @Transactional
    public void update(UUID id, Sale sale, String actor) {
        var before = jdbc.queryForList("SELECT to_jsonb(i)::text FROM shop_item i WHERE id=? AND revision=? FOR UPDATE",
            String.class, id, sale.revision());
        if (before.isEmpty()) throw new StateConflictException("Refresh the catalog before saving");
        jdbc.update("""
            UPDATE shop_item SET price_diamonds=?, active=?, starts_at=?, ends_at=?, stock=?,revision=revision+1 WHERE id=?
            """, sale.priceDiamonds(), sale.active(), sale.startsAt() == null ? null : Timestamp.from(sale.startsAt()),
            sale.endsAt() == null ? null : Timestamp.from(sale.endsAt()), sale.stock(), id);
        jdbc.update("""
            INSERT INTO shop_change(actor,item_id,before_sale,after_sale)
            SELECT ?,id,?::jsonb,to_jsonb(i) FROM shop_item i WHERE id=?
            """, actor, before.getFirst(), id);
    }

    public List<Change> changes() {
        return jdbc.query("SELECT * FROM shop_change ORDER BY id DESC LIMIT 100", (r,n) ->
            new Change(r.getString("actor"), r.getObject("item_id", UUID.class), time(r,"occurred_at"),
                r.getString("before_sale"), r.getString("after_sale")));
    }
}
