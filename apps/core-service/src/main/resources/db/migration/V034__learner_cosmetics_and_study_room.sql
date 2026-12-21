CREATE TABLE learner_cosmetic (
    learner_id uuid PRIMARY KEY REFERENCES app_user(id),
    theme text NOT NULL DEFAULT 'DEFAULT' CHECK (theme IN ('DEFAULT', 'OCEAN')),
    trial_expires_at timestamptz
);

CREATE TABLE cosmetic_trial_use (
    learner_id uuid NOT NULL REFERENCES app_user(id),
    idempotency_key text NOT NULL,
    used_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > used_at),
    PRIMARY KEY (learner_id, idempotency_key)
);

CREATE TABLE learner_study_room (
    learner_id uuid PRIMARY KEY REFERENCES app_user(id),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
    plant_position text NOT NULL DEFAULT 'LEFT' CHECK (plant_position IN ('LEFT', 'RIGHT', 'HIDDEN')),
    lamp_position text NOT NULL DEFAULT 'RIGHT' CHECK (lamp_position IN ('LEFT', 'RIGHT', 'HIDDEN')),
    companion_visible boolean NOT NULL DEFAULT true,
    focus_minutes integer NOT NULL DEFAULT 25 CHECK (focus_minutes BETWEEN 1 AND 120),
    break_minutes integer NOT NULL DEFAULT 5 CHECK (break_minutes BETWEEN 1 AND 60),
    phase text NOT NULL DEFAULT 'FOCUS' CHECK (phase IN ('FOCUS', 'BREAK')),
    remaining_seconds integer NOT NULL DEFAULT 1500 CHECK (remaining_seconds >= 0),
    ends_at timestamptz
);
