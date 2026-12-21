CREATE TABLE learner_feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    request_key uuid NOT NULL,
    category text NOT NULL CHECK (category IN ('BUG','SUGGESTION')),
    message text NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
    created_at timestamptz NOT NULL DEFAULT now(),
    reply text CHECK (length(reply) BETWEEN 1 AND 2000),
    closed_by uuid REFERENCES app_user(id),
    closed_at timestamptz,
    CHECK ((reply IS NULL) = (closed_at IS NULL) AND (closed_by IS NULL) = (closed_at IS NULL)),
    UNIQUE (learner_id, request_key)
);
CREATE INDEX learner_feedback_history ON learner_feedback (learner_id, created_at DESC);
CREATE INDEX learner_feedback_open ON learner_feedback (created_at) WHERE closed_at IS NULL;
