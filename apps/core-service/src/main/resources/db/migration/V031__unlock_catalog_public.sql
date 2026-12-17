-- Unlock all catalog items to PUBLIC while keeping the Plus gating mechanism and entitlement definitions intact.
UPDATE lesson_metadata
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    version = version + 1,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE curriculum_path
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE toeic_test_catalog
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE grammar_bank_catalog
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE grammar_topic_catalog
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE grammar_subtopic_catalog
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE vocabulary_pack
SET access_mode = 'PUBLIC',
    required_feature_key = NULL
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;

UPDATE speaking_scenario
SET access_mode = 'PUBLIC',
    required_feature_key = NULL,
    updated_at = now()
WHERE access_mode <> 'PUBLIC' OR required_feature_key IS NOT NULL;
