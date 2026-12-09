-- Additive full-listening audio mapping per TOEIC catalog test.
-- Populated by standalone importer (tools/data-import/import_toeic_full_audio.py).

CREATE TABLE IF NOT EXISTS toeic_full_listening_audio (
    catalog_id UUID PRIMARY KEY REFERENCES toeic_test_catalog(id) ON DELETE CASCADE,
    asset_id UUID NOT NULL REFERENCES content_asset(id) ON DELETE RESTRICT,
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
    source_kind TEXT NOT NULL CHECK (source_kind IN ('STITCHED', 'EXTERNAL_MP3')),
    cue_sheet JSONB NOT NULL DEFAULT '[]'::jsonb,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_toeic_full_listening_audio_asset_id
    ON toeic_full_listening_audio(asset_id);
