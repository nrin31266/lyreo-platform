-- Shared TOEIC Listening Directions (5 global clips + optional Part 1 sample photo).
-- Seeded with canonical ETS direction copy; media asset links are populated by tools/data-import/import_toeic_directions.py.

CREATE TABLE IF NOT EXISTS toeic_shared_direction (
    code TEXT PRIMARY KEY CHECK (code IN ('LISTENING_INTRO', 'PART_1', 'PART_2', 'PART_3', 'PART_4')),
    part INTEGER CHECK (part IS NULL OR (part BETWEEN 1 AND 4)),
    sort_order INTEGER NOT NULL UNIQUE,
    title TEXT NOT NULL,
    body_en TEXT NOT NULL,
    body_vi TEXT NOT NULL,
    audio_asset_id UUID REFERENCES content_asset(id) ON DELETE SET NULL,
    duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds > 0),
    sample_image_asset_id UUID REFERENCES content_asset(id) ON DELETE SET NULL,
    sample_caption_en TEXT,
    sample_caption_vi TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO toeic_shared_direction (
    code, part, sort_order, title, body_en, body_vi, sample_caption_en, sample_caption_vi
)
VALUES
(
    'LISTENING_INTRO',
    NULL,
    1,
    'LISTENING TEST',
    'In the Listening test, you will be asked to demonstrate how well you understand spoken English. The entire Listening test will last approximately 45 minutes. There are four parts, and directions are given for each part. You must mark your answers on the separate answer sheet. Do not write your answers in your test book.',
    'Trong phần thi Nghe, bạn sẽ được đánh giá khả năng nghe hiểu tiếng Anh. Toàn bộ phần thi Nghe kéo dài khoảng 45 phút, gồm 4 phần và có hướng dẫn trước mỗi phần. Hãy chọn đáp án trực tiếp trên màn hình.',
    NULL,
    NULL
),
(
    'PART_1',
    1,
    2,
    'PART 1 · PHOTOGRAPHS',
    'Directions: For each question in this part, you will hear four statements about a picture in your test book. When you hear the statements, you must select the one statement that best describes what you see in the picture. Then find the number of the question on your answer sheet and mark your answer. The statements will not be printed in your test book and will be spoken only one time.',
    'Hướng dẫn: Ở mỗi câu, bạn sẽ nghe 4 câu mô tả về một bức tranh. Các câu mô tả sẽ không được in trên đề và chỉ được đọc duy nhất 1 lần. Hãy chọn câu mô tả đúng nhất nội dung bức tranh.',
    'Statement (C), "They''re sitting at a table," is the best description of the picture, so you should select answer (C) and mark it on your answer sheet.',
    'Câu (C), "They''re sitting at a table," mô tả đúng nhất bức tranh nên đáp án mẫu là (C).'
),
(
    'PART_2',
    2,
    3,
    'PART 2 · QUESTION-RESPONSE',
    'Directions: You will hear a question or statement and three responses spoken in English. They will not be printed in your test book and will be spoken only one time. Select the best response to the question or statement and mark the letter (A), (B), or (C) on your answer sheet.',
    'Hướng dẫn: Bạn sẽ nghe một câu hỏi hoặc câu nói cùng 3 lời đáp bằng tiếng Anh. Câu hỏi và các đáp án không in trên đề và chỉ đọc 1 lần. Chọn lời đáp phù hợp nhất (A), (B) hoặc (C).',
    NULL,
    NULL
),
(
    'PART_3',
    3,
    4,
    'PART 3 · CONVERSATIONS',
    'Directions: You will hear some conversations between two or more people. You will be asked to respond to three questions about what the speakers say in each conversation. Select the best response to each question and mark the letter (A), (B), (C), or (D) on your answer sheet. The conversations will not be printed in your test book and will be spoken only one time.',
    'Hướng dẫn: Bạn sẽ nghe các đoạn hội thoại giữa hai hoặc nhiều người và trả lời 3 câu hỏi cho mỗi đoạn hội thoại. Các đoạn hội thoại chỉ được phát duy nhất 1 lần.',
    NULL,
    NULL
),
(
    'PART_4',
    4,
    5,
    'PART 4 · TALKS',
    'Directions: You will hear some talks given by a single speaker. You will be asked to respond to three questions about what the speaker says in each talk. Select the best response to each question and mark the letter (A), (B), (C), or (D) on your answer sheet. The talks will not be printed in your test book and will be spoken only one time.',
    'Hướng dẫn: Bạn sẽ nghe các bài nói ngắn do một người trình bày và trả lời 3 câu hỏi liên quan cho mỗi bài nói. Các bài nói chỉ được phát duy nhất 1 lần.',
    NULL,
    NULL
)
ON CONFLICT (code) DO NOTHING;
