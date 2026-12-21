CREATE TABLE shop_item (
    id uuid PRIMARY KEY,
    sku text UNIQUE NOT NULL,
    name text NOT NULL,
    price_diamonds integer NOT NULL CHECK (price_diamonds BETWEEN 1 AND 1000000),
    item_kind text NOT NULL CHECK (item_kind IN ('THEME','CONSUMABLE','RENTAL')),
    active boolean NOT NULL DEFAULT false,
    starts_at timestamptz,
    ends_at timestamptz,
    stock integer CHECK (stock >= 0),
    revision bigint NOT NULL DEFAULT 0,
    CHECK (starts_at < ends_at)
);
CREATE TABLE learner_inventory (
    learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    item_id uuid NOT NULL REFERENCES shop_item(id),
    quantity integer NOT NULL CHECK (quantity > 0),
    acquired_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    PRIMARY KEY (learner_id,item_id)
);
CREATE TABLE shop_favorite (
    learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    item_id uuid NOT NULL REFERENCES shop_item(id),
    PRIMARY KEY (learner_id,item_id)
);
CREATE TABLE shop_purchase (
    id uuid PRIMARY KEY,
    learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    item_id uuid NOT NULL REFERENCES shop_item(id),
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
    unit_price integer NOT NULL CHECK (unit_price > 0),
    total_price integer NOT NULL CHECK (total_price = unit_price * quantity),
    balance_after integer NOT NULL CHECK (balance_after >= 0),
    idempotency_key uuid NOT NULL,
    purchased_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (learner_id, idempotency_key)
);
CREATE INDEX shop_purchase_history ON shop_purchase(learner_id,purchased_at DESC);
CREATE INDEX shop_purchase_item ON shop_purchase(item_id,purchased_at DESC);
CREATE TABLE shop_change (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor text NOT NULL,
    item_id uuid NOT NULL REFERENCES shop_item(id),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    before_sale jsonb NOT NULL,
    after_sale jsonb NOT NULL
);
-- Only Admin can open a sale. These initial draft prices are never live on migration.
INSERT INTO shop_item(id,sku,name,price_diamonds,item_kind) VALUES
 ('00000000-0000-0000-0000-000000000241','focus-boost','Ocean preview · 1 h',5,'CONSUMABLE'),
 ('00000000-0000-0000-0000-000000000242','theme-ocean','Ocean',50,'THEME'),
 ('00000000-0000-0000-0000-000000000243','theme-ocean-day','Ocean · 24 h',20,'RENTAL');
