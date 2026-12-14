-- Scope the low-priority seeded route. Keep existing operator-configured routes unchanged.
UPDATE ai_capability_route r SET config_json = r.config_json || '{"personalOnly":true}'::jsonb
FROM ai_provider p WHERE r.provider_id=p.id AND p.code='GROQ' AND r.capability='STT'
AND r.model='whisper-large-v3-turbo' AND r.priority=1000 AND r.config_json='{}'::jsonb;

CREATE TABLE lesson_processing_limits (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  settings jsonb NOT NULL
);
INSERT INTO lesson_processing_limits(settings) VALUES
('{"free":2,"plus":6,"queue":50,"hourlyMinutes":30,"dailyMinutes":120,"reservePercent":15,"maxWaitHours":24,"groq":true,"local":true,"captions":true}');

CREATE TABLE lesson_sentence_report (
    sentence_id uuid REFERENCES lesson_sentence(id) ON DELETE CASCADE,
    learner_id uuid REFERENCES app_user(id) ON DELETE CASCADE,
    PRIMARY KEY (sentence_id, learner_id)
);
