CREATE TABLE learner_notebook_revision (
    learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    entry_id uuid NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    kind varchar(16) NOT NULL CHECK (kind IN ('NOTE','READING','JOURNAL','EMAIL','TRANSLATION','RETELL')),
    title varchar(160) NOT NULL,
    folder varchar(80) NOT NULL,
    tags varchar(300) NOT NULL,
    source varchar(300) NOT NULL,
    body text NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (learner_id, entry_id, revision)
);
