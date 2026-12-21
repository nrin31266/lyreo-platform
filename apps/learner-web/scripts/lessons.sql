-- The UUID suffix identifies the catalog row. Keep synthetic videos local to the fixture.
BEGIN;
CREATE TEMP TABLE catalog AS
SELECT n, ('81000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid AS id, title,
       (ARRAY['A2','B2','B1','A1','C1','C2'])[(n-1)%6+1] AS cefr,
       (ARRAY['AUDIO','TEXT','YOUTUBE'])[(n-1)%3+1] AS source,
       CASE WHEN n%3=0 THEN 'QAclip' || lpad(n::text,5,'0') END AS video,
       CASE WHEN n%2=1 THEN 'qa-journeys' ELSE 'qa-conversations' END AS channel
FROM unnest(ARRAY[
    'Morning coffee','City commute','At the station','Cooking together','A local market','Ordering lunch',
    'The last train','A book club','A coastal walk','The weekend plan','A first interview','Talking about music',
    'An early flight','Asking for directions','A mountain trail','Working from home','Lunch with friends','Weather forecast',
    'A family trip','Opening a bank account','A riverside tour','A new neighbour','A day off','An evening concert',
    'A winter holiday','A birthday invitation','My train ride'
]) WITH ORDINALITY AS titles(title,n);
INSERT INTO lesson_category(id, name, translations) VALUES
 ('82000000-0000-4000-8000-000000000001','Travel','{"en":"Travel","vi":"Du lịch"}'),
 ('82000000-0000-4000-8000-000000000002','Daily life','{"en":"Daily life","vi":"Đời sống"}');
INSERT INTO lesson_youtube_channel(channel_id, title) VALUES
 ('qa-journeys','QA Journeys'),('qa-conversations','QA Conversations');
INSERT INTO lesson_youtube_source(video_id, title, channel_id, channel_title, duration_ms, embed_allowed)
SELECT video, catalog.title, channel, c.title, 90000, true FROM catalog
JOIN lesson_youtube_channel c ON c.channel_id=channel WHERE video IS NOT NULL;

INSERT INTO lesson(id, title, source_type, canonical_audio_object_key, status)
SELECT id, title, source, CASE WHEN video IS NULL THEN 'qa-clip.wav' END, 'PUBLISHED' FROM catalog;
UPDATE lesson_metadata m SET visible=true, description='Listening practice: ' || c.title,
       access_mode=CASE WHEN n=2 THEN 'FEATURE' ELSE 'PUBLIC' END,
       required_feature_key=CASE WHEN n=2 THEN 'lesson.plus-lessons' END,
       updated_at=now() - n * interval '1 millisecond'
FROM catalog c WHERE m.lesson_id=c.id;
INSERT INTO lesson_category_membership(lesson_id,category_id)
SELECT id, CASE WHEN n%2=1 AND n<>1 THEN '82000000-0000-4000-8000-000000000001'::uuid
                ELSE '82000000-0000-4000-8000-000000000002'::uuid END FROM catalog;
INSERT INTO lesson_sentence(id, lesson_id, position, text, audio_start_ms, audio_end_ms)
SELECT ('83000000-0000-4000-8000-' || lpad((n*10+pos)::text,12,'0'))::uuid, id, pos,
       CASE WHEN n IN (3,27) THEN (ARRAY['Where is my train?','It leaves from platform two.'])[pos]
            ELSE (ARRAY['Listen carefully.','Now try again.'])[pos] END,
       (pos-1)*2000, pos*2000
FROM catalog CROSS JOIN generate_series(1,2) pos;
INSERT INTO lesson_activity(id,lesson_id,activity_type,position)
SELECT ('84000000-0000-4000-8000-' || lpad((n*10+pos)::text,12,'0'))::uuid, id,
       (ARRAY['WATCH','DICTATION','SHADOWING'])[pos], pos
FROM catalog CROSS JOIN generate_series(1,3) pos
WHERE pos=1 OR (pos=2 AND n%4<>0) OR (pos=3 AND n%2=1);
INSERT INTO lesson_activity_sentence(activity_id,sentence_id)
SELECT a.id,s.id FROM catalog c JOIN lesson_activity a ON a.lesson_id=c.id
JOIN lesson_sentence s ON s.lesson_id=c.id;

-- Clip-relative timings. The second sentence deliberately has no word alignment.
CREATE TEMP TABLE studio ON COMMIT DROP AS
SELECT s.id, s.lesson_id, d.*
FROM (VALUES
 (7,1,'Meet me by the bank.',0,1600,'Gặp tôi cạnh ngân hàng nhé.','miːt mi baɪ ðə bæŋk',
  '{
    "thoughtGroups":[{"tokenStart":0,"tokenEnd":2},{"tokenStart":2,"tokenEnd":5}],
    "vocabulary":[{"tokenStart":4,"tokenEnd":5,"surface":"bank","label":"noun","explanation":"A place to keep money.","importance":"HIGH","canonicalForm":"bank","headwordId":null}],
    "grammar":[{"tokenStart":2,"tokenEnd":5,"surface":"by the bank","label":"Prepositional phrase","explanation":"By means next to here.","importance":"HIGH","canonicalForm":null,"headwordId":null}],
    "notes":[{"tokenStart":0,"tokenEnd":2,"kind":"USAGE","text":"Use this to suggest a meeting place."}]
  }'::jsonb),
 (7,2,'Don''t miss the train!',2200,4000,'Đừng lỡ chuyến tàu nhé!','doʊnt mɪs ðə treɪn','{}'),
 (6,1,'Can I order lunch?',0,2100,'Tôi gọi món trưa được không?','kæn aɪ ˈɔrdɚ lʌntʃ',
  '{"thoughtGroups":[{"tokenStart":0,"tokenEnd":2},{"tokenStart":2,"tokenEnd":4}]}'),
 (6,2,'Yes, of course.',3000,4700,'Vâng, tất nhiên rồi.','jɛs əv kɔrs','{}')
) d(n,pos,line,start_ms,end_ms,translation,ipa,details)
JOIN catalog c ON c.n=d.n
JOIN lesson_sentence s ON s.lesson_id=c.id AND s.position=d.pos;

UPDATE lesson_sentence s SET text=d.line, audio_start_ms=d.start_ms, audio_end_ms=d.end_ms
FROM studio d WHERE s.id=d.id;

CREATE TEMP TABLE studio_words ON COMMIT DROP AS
SELECT d.id, w.* FROM (VALUES
 (7,0,'Meet',0,320,0,4), (7,1,'me',320,560,5,7), (7,2,'by',560,830,8,10),
 (7,3,'the',830,1050,11,14), (7,4,'bank',1050,1600,15,19),
 (6,0,'Can',0,400,0,3), (6,1,'I',400,700,4,5), (6,2,'order',700,1400,6,11),
 (6,3,'lunch',1400,2100,12,17)
) w(lesson,idx,word,start_ms,end_ms,char_start,char_end)
JOIN studio d ON d.n=w.lesson AND d.pos=1;

INSERT INTO lesson_word_timestamp(id,sentence_id,position,surface_text,start_ms,end_ms)
SELECT gen_random_uuid(),id,idx,word,start_ms,end_ms FROM studio_words;

INSERT INTO lesson_annotation(id,lesson_id,sentence_id,annotation_type,payload_json)
SELECT gen_random_uuid(),d.lesson_id,d.id,'CONTENT',d.details || jsonb_build_object(
    'id',d.id,'text',d.line,'translation',d.translation,'ipa',d.ipa,'ipaAccent','US','ipaVersion','qa-v1',
    'words',COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'text',word,'startMs',start_ms,'endMs',end_ms,'charStart',char_start,'charEnd',char_end,
        'tokenStart',idx,'tokenEnd',idx+1) ORDER BY idx) FROM studio_words w WHERE w.id=d.id),'[]'))
FROM studio d;

-- Publishing last preserves Core's immutable snapshot guard.
INSERT INTO lesson_authoring(lesson_id, video_id, source_start_ms, source_end_ms, revision,
                             approved_revision, content_profile, document, generation_options, published_at)
SELECT c.id, c.video, 1200, CASE WHEN c.video IS NULL THEN 5200 ELSE 31200 END, 1, 1,
       jsonb_build_object('cefr',c.cefr,'contentType','CONVERSATION'),
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'id',s.id,'text',s.text,'usage','LEARN','hidden',false,
           'words',COALESCE((SELECT jsonb_agg(jsonb_build_object(
               'text',w.surface_text,'startMs',w.start_ms,'endMs',w.end_ms,
               'charStart',0,'charEnd',length(w.surface_text),'tokenStart',w.position,'tokenEnd',w.position+1
           ) ORDER BY w.position) FROM lesson_word_timestamp w WHERE w.sentence_id=s.id),'[]'::jsonb),
           'coarseStartMs',s.audio_start_ms,'coarseEndMs',s.audio_end_ms,
           'dictationSelected',true,'shadowingSelected',true,
           'dictationEligible',true,'shadowingEligible',true
       ) ORDER BY s.position) FROM lesson_sentence s WHERE s.lesson_id=c.id),'[]'::jsonb),
       jsonb_build_object('activities',jsonb_build_array('DICTATION','SHADOWING')),
       now()
FROM catalog c;
INSERT INTO lesson_community(lesson_id) SELECT id FROM catalog WHERE n=27;
INSERT INTO lesson_shelf(learner_id,lesson_id,charged,created_at)
SELECT :'learner', id, true, now()-interval '2 days' FROM catalog WHERE n=27;

INSERT INTO lesson_progress(learner_id, lesson_id, status, started_at, completed_at, last_activity_at)
SELECT :'learner', id, CASE WHEN n=1 THEN 'COMPLETED' ELSE 'IN_PROGRESS' END,
       now()-interval '1 hour', CASE WHEN n=1 THEN now() END, now()
FROM catalog WHERE n IN (1,3);
INSERT INTO lesson_activity_progress(learner_id,activity_id,status,completed_items,total_items,best_score,
                                     started_at,completed_at,last_practiced_at)
SELECT :'learner', a.id, CASE WHEN n=1 THEN 'COMPLETED' ELSE 'IN_PROGRESS' END,
       CASE WHEN n=1 THEN 2 ELSE 1 END, 2, CASE WHEN n=1 THEN 100 ELSE 95 END,
       now()-interval '1 hour', CASE WHEN n=1 THEN now() END, now()
FROM catalog c JOIN lesson_activity a ON a.lesson_id=c.id
WHERE n=1 OR (n=3 AND a.activity_type='DICTATION');
INSERT INTO lesson_practice_attempt(id, learner_id, lesson_id, activity_id, sentence_id, activity_type,
                                    server_score, answer_text, created_at)
SELECT gen_random_uuid(), :'learner', c.id, a.id, s.id, a.activity_type, 60+5*i,
       CASE WHEN s.position=1 THEN 'Where is train?' ELSE 'It leaves from two.' END,
       now() - (8-i)*interval '1 minute'
FROM catalog c JOIN lesson_activity a ON a.lesson_id=c.id
CROSS JOIN generate_series(1,7) i JOIN lesson_sentence s ON s.lesson_id=c.id AND s.position=2-i%2
WHERE c.n=3 AND a.activity_type='DICTATION';
COMMIT;

-- Use Core's metadata cache. No downloader or inference provider is required.
UPDATE lesson_youtube_source SET english_captions_checked_at=now(),updated_at=now()
WHERE video_id LIKE 'QAclip%';
INSERT INTO lesson_youtube_source(video_id,title,channel_id,duration_ms,embed_allowed,english_captions_checked_at)
VALUES ('QAcreate008','Crossing the river','qa-journeys',960250,true,now()),
       ('QAblocked08','No embedding','qa-journeys',90000,false,now());
