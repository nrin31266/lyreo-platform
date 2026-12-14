ALTER TABLE lesson_source_preview DROP CONSTRAINT lesson_source_preview_check,
  ADD CONSTRAINT lesson_source_preview_check CHECK (end_ms > start_ms AND end_ms - start_ms <= 720000);

UPDATE lesson_metadata m SET access_mode='PUBLIC', required_feature_key=NULL, version=version+1
FROM lesson l WHERE l.id=m.lesson_id AND l.source_type='YOUTUBE'
AND (m.access_mode <> 'PUBLIC' OR m.required_feature_key IS NOT NULL);

INSERT INTO ai_provider(id,code,display_name,base_url,enabled)
VALUES(gen_random_uuid(),'GROQ','Groq','https://api.groq.com/openai/v1',false)
ON CONFLICT(code) DO NOTHING;
INSERT INTO ai_capability_route(id,provider_id,capability,model,priority,enabled)
SELECT gen_random_uuid(),id,'STT','whisper-large-v3-turbo',1000,true FROM ai_provider WHERE code='GROQ'
ON CONFLICT(capability,provider_id,model) DO NOTHING;

-- A shared private snapshot remains distinct from the editable editorial copy.
CREATE TABLE lesson_community (
  lesson_id uuid PRIMARY KEY REFERENCES lesson(id) ON DELETE CASCADE,
  review_id uuid UNIQUE REFERENCES lesson(id) ON DELETE SET NULL,
  rejected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE lesson_shelf (
  learner_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES lesson(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  charged boolean NOT NULL,
  PRIMARY KEY (learner_id,lesson_id)
);
CREATE INDEX lesson_shelf_owner_time ON lesson_shelf(learner_id,created_at);
CREATE INDEX lesson_shelf_snapshot ON lesson_shelf(lesson_id);
CREATE INDEX lesson_video_ranges ON lesson_authoring(video_id,source_start_ms,source_end_ms);
CREATE TABLE lesson_inference_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 1 AND 720000)
);
CREATE INDEX lesson_inference_window ON lesson_inference_usage(started_at);

CREATE FUNCTION lesson_owned_or_public(target uuid, learner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS (SELECT FROM lesson_community WHERE lesson_id=target)
     OR EXISTS (SELECT FROM lesson_shelf WHERE learner_id=learner AND lesson_id=target)
$$;

CREATE VIEW lesson_community_state AS
SELECT c.*, a.video_id, a.source_start_ms, a.source_end_ms, a.active_job_id,
  CASE WHEN a.published_at IS NOT NULL THEN 'READY'
       WHEN j.status IN ('CANCELLED','CANCEL_REQUESTED','FAILED') OR j.id IS NULL THEN 'FAILED'
       ELSE j.status END AS state,
  j.current_step, j.error_code
FROM lesson_community c JOIN lesson_authoring a USING(lesson_id)
LEFT JOIN background_job j ON j.id=a.active_job_id;
