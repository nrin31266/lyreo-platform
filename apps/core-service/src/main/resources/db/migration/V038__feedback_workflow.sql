ALTER TABLE learner_feedback
    DROP CONSTRAINT learner_feedback_category_check,
    ADD CONSTRAINT feedback_category CHECK (category IN ('BUG', 'SUGGESTION', 'RATING')),
    ADD COLUMN source_type text NOT NULL DEFAULT 'SYSTEM'
        CHECK (source_type IN ('SYSTEM','LESSON','SENTENCE','VOCABULARY','GRAMMAR','TOEIC','CURRICULUM','SHOP')),
    ADD COLUMN source_id uuid,
    ADD COLUMN source_revision bigint CHECK (source_revision >= 0),
    ADD COLUMN flag text CHECK (flag IN ('TEXT','TRANSLATION','TIMING','AUDIO','SCORE','OTHER')),
    ADD COLUMN stars smallint CHECK (stars BETWEEN 1 AND 5),
    ADD COLUMN difficulty text CHECK (difficulty IN ('EASY','RIGHT','HARD')),
    ADD COLUMN revision bigint NOT NULL DEFAULT 0,
    ADD COLUMN request_fingerprint text,
    ADD CONSTRAINT feedback_source CHECK ((source_type = 'SYSTEM') = (source_id IS NULL)),
    ADD CONSTRAINT feedback_rating CHECK (
        (category = 'RATING' AND stars IS NOT NULL AND difficulty IS NOT NULL)
        OR (category <> 'RATING' AND stars IS NULL AND difficulty IS NULL)
    );

CREATE TABLE learner_feedback_audit (
    ticket_id uuid NOT NULL REFERENCES learner_feedback(id) ON DELETE CASCADE,
    revision bigint NOT NULL,
    action text NOT NULL CHECK (action IN ('SUBMITTED','EDITED','CLOSED')),
    actor_id uuid NOT NULL REFERENCES app_user(id),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (ticket_id, revision)
);
