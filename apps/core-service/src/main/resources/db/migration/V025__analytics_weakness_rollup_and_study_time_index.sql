-- Roll up legacy per-word VOCABULARY weakness rows into one SRS review category row per learner.
INSERT INTO learner_weakness (learner_id, weakness_type, weakness_key, severity, sample_count, updated_at)
SELECT
    learner_id,
    'VOCABULARY',
    'VOCABULARY',
    ROUND(SUM(severity * sample_count) / NULLIF(SUM(sample_count), 0), 2),
    SUM(sample_count),
    MAX(updated_at)
FROM learner_weakness
WHERE weakness_type = 'VOCABULARY'
  AND weakness_key <> 'VOCABULARY'
  AND sample_count > 0
GROUP BY learner_id
ON CONFLICT (learner_id, weakness_type, weakness_key) DO UPDATE SET
    severity = ROUND(
        ((learner_weakness.severity * learner_weakness.sample_count) + (excluded.severity * excluded.sample_count))
        / NULLIF(learner_weakness.sample_count + excluded.sample_count, 0),
        2
    ),
    sample_count = learner_weakness.sample_count + excluded.sample_count,
    updated_at = GREATEST(learner_weakness.updated_at, excluded.updated_at);

DELETE FROM learner_weakness
WHERE weakness_type = 'VOCABULARY'
  AND weakness_key <> 'VOCABULARY';

-- Leaderboard-ready index for daily study time queries across learners.
CREATE INDEX IF NOT EXISTS idx_learner_daily_activity_date_study_seconds
    ON learner_daily_activity (activity_date, study_seconds DESC, learner_id);
