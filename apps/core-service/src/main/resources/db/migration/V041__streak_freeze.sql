-- WEB-26: one consumable protects one already-missed UTC day.
CREATE TABLE streak_freeze_use (
    id uuid PRIMARY KEY,
    learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    protected_date date NOT NULL,
    idempotency_key uuid NOT NULL,
    remaining_quantity integer NOT NULL CHECK (remaining_quantity >= 0),
    used_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (learner_id, protected_date),
    UNIQUE (learner_id, idempotency_key)
);
CREATE INDEX streak_freeze_use_learner_used ON streak_freeze_use(learner_id, used_at DESC);

INSERT INTO shop_item(id, sku, name, price_diamonds, item_kind, active)
VALUES ('00000000-0000-0000-0000-000000000244', 'streak-freeze', 'Streak Freeze', 30, 'CONSUMABLE', false)
ON CONFLICT (sku) DO NOTHING;
