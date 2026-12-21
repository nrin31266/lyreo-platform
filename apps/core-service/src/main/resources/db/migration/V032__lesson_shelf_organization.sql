CREATE TABLE lesson_shelf_organization (
    learner_id uuid PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE lesson_shelf
    ADD COLUMN organization jsonb,
    ADD COLUMN organization_position integer,
    ADD CONSTRAINT lesson_shelf_organization_active CHECK (
        (organization IS NULL AND organization_position IS NULL)
        OR (organization IS NOT NULL AND organization_position IS NOT NULL AND removed_at IS NULL)
    );
