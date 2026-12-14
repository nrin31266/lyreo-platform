-- Dedicated Chat AI (TUTOR_LLM) providers and default disabled routes.
-- Admins supply API keys and enable the desired provider(s) in Admin AI Settings.

INSERT INTO ai_provider (id, code, display_name, base_url, encrypted_api_key, key_last4, enabled, connection_status)
VALUES
    ('a1111111-1111-4111-8111-111111111001', 'TUTOR_DEEPSEEK', 'DeepSeek · Chat AI', 'https://api.deepseek.com', NULL, NULL, FALSE, 'UNKNOWN'),
    ('a1111111-1111-4111-8111-111111111002', 'TUTOR_GROQ', 'Groq · Chat AI', 'https://api.groq.com/openai/v1', NULL, NULL, FALSE, 'UNKNOWN'),
    ('a1111111-1111-4111-8111-111111111003', 'TUTOR_GEMINI', 'Gemini · Chat AI', 'https://generativelanguage.googleapis.com/v1beta', NULL, NULL, FALSE, 'UNKNOWN')
ON CONFLICT (code) DO NOTHING;

INSERT INTO ai_capability_route (id, capability, provider_id, model, priority, is_fallback, enabled, config_json)
SELECT
    seed.route_id,
    'TUTOR_LLM',
    p.id,
    seed.model,
    seed.priority,
    seed.is_fallback,
    FALSE,
    '{}'::jsonb
FROM (
    VALUES
        ('b1111111-1111-4111-8111-111111111001'::uuid, 'TUTOR_DEEPSEEK', 'deepseek-chat', 1, FALSE),
        ('b1111111-1111-4111-8111-111111111002'::uuid, 'TUTOR_GROQ', 'openai/gpt-oss-120b', 2, TRUE),
        ('b1111111-1111-4111-8111-111111111003'::uuid, 'TUTOR_GEMINI', 'gemini-2.5-flash-lite', 3, TRUE)
) AS seed(route_id, provider_code, model, priority, is_fallback)
JOIN ai_provider p ON p.code = seed.provider_code
ON CONFLICT (capability, provider_id, model) DO NOTHING;
