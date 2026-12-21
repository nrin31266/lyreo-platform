ALTER TABLE learner_feedback
    ADD COLUMN attachment_png bytea CHECK (octet_length(attachment_png) BETWEEN 1 AND 2097152),
    ADD COLUMN has_attachment boolean GENERATED ALWAYS AS (attachment_png IS NOT NULL) STORED;
