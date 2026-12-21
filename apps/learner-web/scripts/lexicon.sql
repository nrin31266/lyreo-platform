-- Disposable editorial publications, backed by the generated QA tone.
BEGIN;
INSERT INTO content_asset(id, sha256, storage_key, mime_type, size_bytes, filename, synthetic, created_by)
VALUES ('80000000-0000-4000-8000-000000000065', :'sha', 'qa-clip.wav', 'audio/wav', :bytes, 'qa-clip.wav', true, 'qa');

INSERT INTO lexicon_headword(id, language, identity_form) VALUES
('80000000-0000-4000-8000-000000000060', 'en', 'bank'),
('80000000-0000-4000-8000-000000000070', 'en', 'break the ice');

INSERT INTO content_document(namespace, id, revision, updated_by, draft) VALUES
('lexicon', '80000000-0000-4000-8000-000000000006', 1, 'qa', $bank$
{
  "title":"bank","type":"WORD","headwordId":"80000000-0000-4000-8000-000000000060",
  "sourceMetadataJson":"{\"name\":\"Lyreo QA\"}","licenseText":"CC0",
  "items":[{"id":"80000000-0000-4000-8000-000000000066","partOfSpeech":"noun","posTitle":"Noun",
    "etymologyNumber":1,"etymologyText":"From a word for a bench."}],
  "forms":[{"id":"80000000-0000-4000-8000-000000000067","itemId":"80000000-0000-4000-8000-000000000066",
    "form":"banks","tags":["plural"]}],
  "senses":[
    {"id":"80000000-0000-4000-8000-000000000061","itemId":"80000000-0000-4000-8000-000000000066",
     "definitionEn":"A place to keep money.","translationVi":"ngân hàng","translationStatus":"VERIFIED",
     "definitions":{"en":"A place to keep money.","vi":"ngân hàng"},"sourceContext":{"source":"Lyreo QA"},
     "examples":[{"text":"I put my savings in the bank.","translation":"Tôi gửi tiền tiết kiệm vào ngân hàng."}],
     "tags":["finance"],"rawGlosses":[]},
    {"id":"80000000-0000-4000-8000-000000000062","itemId":"80000000-0000-4000-8000-000000000066",
     "definitionEn":"The land beside a river.","translationVi":"bờ sông","translationStatus":"VERIFIED",
     "definitions":{"en":"The land beside a river.","vi":"bờ sông"},"sourceContext":{"source":"Lyreo QA"},
     "examples":[{"text":"We sat on the river bank.","translation":"Chúng tôi ngồi trên bờ sông."}],
     "tags":["geography"],"rawGlosses":[]}],
  "pronunciations":[
    {"id":"80000000-0000-4000-8000-000000000063","itemId":"80000000-0000-4000-8000-000000000066",
     "accent":"US","ipa":"/bæŋk/","assetId":"80000000-0000-4000-8000-000000000065","tags":[],
     "pronunciationContext":{"regions":["US"],"notation_system":"IPA","scope_status":"EXPLICIT"}},
    {"id":"80000000-0000-4000-8000-000000000064","itemId":"80000000-0000-4000-8000-000000000066",
     "accent":"UK","ipa":"/baŋk/","tags":[],
     "pronunciationContext":{"regions":["UK"],"notation_system":"IPA","scope_status":"EXPLICIT"}}],
  "translations":[]
}
$bank$),
('lexicon', '80000000-0000-4000-8000-000000000007', 1, 'qa', $phrase$
{
  "title":"break the ice","type":"PHRASE","headwordId":"80000000-0000-4000-8000-000000000070",
  "sourceMetadataJson":"{\"name\":\"Lyreo QA\"}","licenseText":"CC0",
  "items":[{"id":"80000000-0000-4000-8000-000000000072","partOfSpeech":"phrase","posTitle":"Phrase"}],
  "forms":[],"pronunciations":[],"translations":[],
  "senses":[{"id":"80000000-0000-4000-8000-000000000071","itemId":"80000000-0000-4000-8000-000000000072",
    "definitionEn":"To make a new group feel comfortable.","translationStatus":"MISSING",
    "definitions":{"en":"To make a new group feel comfortable."},"sourceContext":{"source":"Lyreo QA"},
    "examples":[{"text":"We played a game to break the ice."}],"tags":[],"rawGlosses":[]}]
}
$phrase$);

INSERT INTO content_publication(id, namespace, document_id, revision, content, reason, published_by)
SELECT id, namespace, id, revision, draft, 'Synthetic E2E fixture', 'qa' FROM content_document
WHERE namespace='lexicon' AND id IN ('80000000-0000-4000-8000-000000000006','80000000-0000-4000-8000-000000000007');
UPDATE content_document SET publication_id=id, status='PUBLISHED'
WHERE namespace='lexicon' AND id IN ('80000000-0000-4000-8000-000000000006','80000000-0000-4000-8000-000000000007');
INSERT INTO content_search_term(namespace, document_id, kind, term, display_form) VALUES
('lexicon', '80000000-0000-4000-8000-000000000006', 'HEADWORD', 'bank', 'bank'),
('lexicon', '80000000-0000-4000-8000-000000000006', 'FORM', 'banks', 'banks'),
('lexicon', '80000000-0000-4000-8000-000000000007', 'HEADWORD', 'break the ice', 'break the ice');
COMMIT;
