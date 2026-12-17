ALTER TABLE lesson_shelf
    ADD COLUMN removed_at timestamptz NULL;

CREATE INDEX lesson_shelf_active_owner_time
    ON lesson_shelf (learner_id, created_at DESC)
    WHERE removed_at IS NULL;

CREATE OR REPLACE FUNCTION lesson_owned_or_public(target uuid, learner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS (SELECT FROM lesson_community WHERE lesson_id = target)
     OR EXISTS (
         SELECT FROM lesson_shelf
         WHERE learner_id = learner AND lesson_id = target AND removed_at IS NULL
     )
$$;
