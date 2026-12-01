-- Runtime cache is deliberately separate from immutable imported pronunciation snapshots.
CREATE TABLE lexicon_pronunciation_audio_cache (
    cache_key varchar(64) PRIMARY KEY CHECK (cache_key ~ '^[0-9a-f]{64}$'),
    state varchar(16) NOT NULL CHECK (state IN ('FETCHING', 'READY', 'FAILED')),
    asset_id uuid REFERENCES content_asset(id) ON DELETE RESTRICT,
    audio_version varchar(64),
    attribution jsonb,
    owner_token uuid,
    lease_until timestamptz,
    error_code varchar(64),
    retry_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((state = 'READY' AND asset_id IS NOT NULL AND audio_version IS NOT NULL
                AND attribution IS NOT NULL AND jsonb_typeof(attribution) = 'object'
                AND owner_token IS NULL AND lease_until IS NULL AND retry_at IS NULL AND error_code IS NULL)
        OR (state = 'FETCHING' AND owner_token IS NOT NULL AND lease_until IS NOT NULL
                AND asset_id IS NULL AND audio_version IS NULL AND attribution IS NULL AND retry_at IS NULL AND error_code IS NULL)
        OR (state = 'FAILED' AND error_code IS NOT NULL AND retry_at IS NOT NULL
                AND asset_id IS NULL AND audio_version IS NULL AND attribution IS NULL AND owner_token IS NULL AND lease_until IS NULL))
);
