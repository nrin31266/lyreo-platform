CREATE TABLE donation_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 0,
    enabled boolean NOT NULL DEFAULT false,
    purpose varchar(500) NOT NULL DEFAULT '',
    url varchar(512) NOT NULL DEFAULT '',
    updated_by uuid REFERENCES app_user(id),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (NOT enabled OR (btrim(purpose) <> '' AND url LIKE 'https://%'))
);
INSERT INTO donation_settings DEFAULT VALUES;
