# Discovery sản phẩm Lyreo

Mục đích: phân biệt vấn đề, bằng chứng hiện có, giả thuyết và việc cần khám phá. Scope/ưu tiên được
quản lý ở [PRD](prd.md); tài liệu này không phải danh sách tính năng.

## Problem statement

Người học tiếng Anh cần biến nội dung thực thành một vòng học có cấu trúc: nghe, nhận biết, luyện
tập, nói và ghi nhớ trong ngữ cảnh. Các công cụ rời rạc như trình phát media, flashcard hoặc chatbot
không tự tạo ra transcript chuẩn hóa, hoạt động luyện tập, phản hồi và lộ trình liên tục.

## Nhóm người dùng và nhu cầu

| Nhóm | Nhu cầu được thừa hưởng từ đặc tả | Mức bằng chứng |
|---|---|---|
| Learner | vào học ít bước; luyện Dictation/Shadowing; lưu từ; học Grammar/TOEIC; theo lộ trình và xem tiến bộ | Chín bài viết công khai cung cấp ngữ cảnh cho việc nghe lại và dùng phụ đề. Các nhu cầu còn lại cần xác minh trực tiếp |
| Admin / Content Manager | tạo Lesson từ nhiều nguồn, chọn hoạt động/enrichment và theo dõi build | Quyết định sản phẩm và một phần implementation hiện có |
| Operator/Developer | chạy local không cần GPU/provider trả phí; workflow dài durable và quan sát được | Engineering decision + code/runbook hiện có |

## Bằng chứng hiện có

- Repository có vertical slices cho Lesson build/Dictation, AI capabilities, Vocabulary, Grammar,
  TOEIC, Curriculum, Gamification, Analytics và notification. Đây là bằng chứng implementation,
  không phải bằng chứng nhu cầu thị trường.
- Bộ dữ liệu Grammar/TOEIC bên ngoài và importer hiện có cho thấy nguồn nội dung sẵn có có thể tái sử
  dụng; dataset lớn không nằm trong Git.
- Tài liệu dự án đã chốt hướng Text/Audio/YouTube, structured practice và contextual annotation.

## Khảo sát trải nghiệm học nghe qua bài viết công khai

**Câu hỏi.** Khi người học đã có video và phụ đề, thao tác nào vẫn khiến họ khó tự luyện? Ngày 13/12/2026, nhóm dùng Agent Reach tìm bài công khai trên Reddit và đối chiếu nội dung bài gốc. Đây là nghiên cứu thứ cấp thực hiện sau khi đã xây dựng các luồng học. Mục đích là kiểm tra lại giả định thiết kế. Tác giả bài viết không được tuyển để dùng thử Lyreo.

**Cách chọn mẫu.** Lấy tám kết quả từ mỗi truy vấn dưới đây. Đơn vị phân tích là bài đăng đầu tiên trong mỗi chủ đề, không gộp bình luận, lượt bình chọn hay số lượt xem. Thứ tự tìm kiếm có thể thay đổi nên bảng lưu cả liên kết từng bài.

```text
site:reddit.com/r/EnglishLearning struggle listening English without subtitles understand
site:reddit.com/r/languagelearning dictation transcribe listening tedious repeat English practice
```

Giữ **9 trong 16 bài** có mô tả bằng tiếng Anh về chính trải nghiệm nghe hoặc chép lời của người đăng. Loại 2 kết quả thiếu phần thân, 1 bài bằng ngôn ngữ khác, 2 bài giới thiệu công cụ tác giả tự xây và 2 bài chủ yếu hỏi về phương pháp hoặc nghiên cứu mà chưa mô tả cụ thể việc tự luyện tương ứng. Chỉ tóm tắt hành vi, không lưu tên tài khoản. Hai cộng đồng có đối tượng khác nhau nên tách kết quả theo truy vấn.

| Nguồn và thời điểm | Trải nghiệm do người đăng kể lại | Câu hỏi đặt ra cho Lyreo |
|---|---|---|
| [E1 · 10/2024](https://www.reddit.com/r/EnglishLearning/comments/1fy0mhe/struggling_to_understand_english_movies_without/) | Khi xem phim không có chữ, người học thường nghe lại một câu hai hoặc ba lần | Có thể phát lại chính câu đó mà không kéo thanh thời gian không? |
| [E2 · 10/2024](https://www.reddit.com/r/EnglishLearning/comments/1fzjs5k/improving_english_listening_skills_without_sub/) | Tự tin về ngữ pháp nhưng chỉ hiểu từng phần khi nghe. Phụ đề tiếng Anh giúp theo kịp | Khi nào người học cần xem chữ để tiếp tục? |
| [E3 · 01/2019](https://www.reddit.com/r/EnglishLearning/comments/alievw/trouble_understand_tv_shows/) | Theo được video YouTube nhưng khó nghe lời thoại trong phim truyền hình | Có nên phân biệt loại nguồn khi đánh giá độ khó? |
| [E4 · 04/2017](https://www.reddit.com/r/EnglishLearning/comments/65zvbv/my_listening_is_10x_worse_my_talking_how_to_fix/) | Đọc hiểu phần lớn phụ đề nhưng bỏ lỡ nhiều đoạn hội thoại khi tắt chữ | Người học có nghe ra cụm bị bỏ sót sau khi đọc không? |
| [E5 · 08/2021](https://www.reddit.com/r/EnglishLearning/comments/p9ed0x/why_is_it_that_i_have_no_problem_understanding/) | Giao tiếp bằng tiếng Anh ở nơi làm việc nhưng cảm thấy lời phim nhỏ và khó phân biệt | Khó khăn do từ vựng, giọng nói hay chất lượng bản thu? |
| [D1 · 12/2018](https://www.reddit.com/r/languagelearning/comments/a8q10f/transcription_technique_pause_and_go_or_all_at/) | Thử cả chép đoạn dài có chừa chỗ trống lẫn dừng sau từng câu rồi so với bản lời | Có thể nghe toàn đoạn trước khi chuyển sang luyện từng câu không? |
| [D2 · 05/2020](https://www.reddit.com/r/languagelearning/comments/gmkggi/anyone_regularly_do_dictation_here/) | Muốn nghe lại vài từ nhưng nút lùi đưa video về trước mười giây | Có thể trở về đầu câu một lần chạm không? |
| [D3 · 05/2026](https://www.reddit.com/r/languagelearning/comments/1tqli0z/any_people_here_do_dictation_practice/) | Khi luyện tiếng Nhật, gõ chậm hơn lời nói nên phải liên tục dừng và tua | Trong lúc nhập, cần bao nhiêu thao tác để nghe lại? |
| [D4 · 09/2016](https://www.reddit.com/r/languagelearning/comments/52pp73/simple_listening_practice_tip/) | Nghe podcast, đọc bản lời rồi nghe lại. Người đăng nhận thấy một nhiệm vụ cụ thể giúp giữ tập trung | Có thể thử nghe trước khi hiện toàn bộ đáp án không? |

### Từ quan sát đến quyết định cần kiểm tra

- **Mốc phát lại.** E1 và D2 cùng mô tả việc quay lại một đoạn ngắn. D3 nêu thêm chi phí chuyển giữa nhập và phát. Với [FR-LSN-003](../requirements/lesson.md), phép thử phù hợp là đếm số lần người học phải tự chỉnh vị trí sau khi yêu cầu nghe lại câu.
- **Thời điểm hiện chữ.** E2 và E4 thấy phụ đề hữu ích, còn D4 mô tả lợi ích tự cảm nhận khi chủ động nghe. Vì vậy cần so sánh gợi ý từng phần với lựa chọn xem toàn câu. Không có căn cứ để ép mọi người tắt phụ đề. [US-LSN-002](../requirements/lesson.md) là điểm bắt đầu để kiểm tra.
- **Trường hợp phản biện.** E3 và E5 cho thấy năng lực giao tiếp hoặc khả năng hiểu một nguồn chưa dự báo được việc nghe nguồn khác. D1 cũng có cách luyện theo đoạn dài. Khi đánh giá cần giữ cùng nguồn âm thanh giữa hai điều kiện và cho phép nghe ngữ cảnh trước khi chép.

**Đối chiếu với nghiên cứu thực nghiệm.** [Mitterer và McQueen (2009), PLOS ONE](https://doi.org/10.1371/journal.pone.0007785) khảo sát người nói tiếng Hà Lan tiếp xúc với giọng Anh vùng Scotland hoặc Australia. Ngôn ngữ của phụ đề ảnh hưởng đến khả năng lặp lại lời nói mới. Điều này gợi ý tách phụ đề tiếng Anh khỏi bản dịch tiếng Việt khi thiết kế phép đo. Nghiên cứu đó không đánh giá giao diện Lyreo hay người học tại VKU.

**Giới hạn.** Truy vấn chủ động tìm khó khăn nên thiên về trải nghiệm gặp trở ngại. D3 chỉ được dùng để phân tích thao tác, không suy rộng sang năng lực nghe tiếng Anh. Không quy đổi tần suất trong bảng thành tỷ lệ người học có nhu cầu. Để đánh giá hiệu quả trên Lyreo cần [quan sát người dùng với nhiệm vụ cụ thể](../coursework/chapter-03.md#36-đo-giá-trị-học-tập).

## Giả thuyết cần kiểm chứng

1. Learner coi trọng việc biến nội dung họ chọn thành bài tập hơn một thư viện nội dung đóng.
2. Context note xuất hiện sau attempt giúp tập trung hơn so với hiển thị tất cả từ đầu.
3. Dictation và Shadowing trong cùng Lesson tạo vòng luyện nghe–nói có giá trị hơn dùng rời rạc.
4. Level, Diamond và Mission tăng retention mà không khuyến khích farm hành vi.
5. Rule-based onboarding đủ cho giai đoạn đầu trước khi có dữ liệu để recommendation.

## Rủi ro discovery

- Scope rộng có thể làm mờ vòng giá trị đầu tiên; phạm vi YouTube của phase đầu còn xung đột
  ([OQ-001](../requirements/open-questions.md#oq-001--youtube-in-the-first-lesson-release)).
- Chất lượng ASR/alignment/pronunciation model thật chưa được chứng minh bởi mock runtime.
- Công thức completion, reward và TOEIC scaled score cần quyết định/nguồn đáng tin cậy.
- YouTube processing cần đánh giá pháp lý/chính sách độc lập với khả năng kỹ thuật adapter.

## Kế hoạch thu thập bằng chứng tiếp theo

- **Thử nghiệm khả dụng với người học (Formative Usability Pilot):** Quy trình chuẩn 4 tác vụ + UMUX-Lite đã đóng gói sẵn tại [usability-pilot-protocol.md](../coursework/evidence/usability-pilot-protocol.md) cùng biểu mẫu ghi nhận [usability_pilot_app.html](../../tools/research/usability_pilot_app.html) để đo thời gian vào bài, số lần phải kéo thanh tua thủ công, tần suất dùng gợi ý tiền tố và thu thập ca lỗi thật.
- **Chấm mù song ngữ chất lượng nội dung:** Bộ chấm mù 30 cặp câu tại [human-eval-blind-sheet.csv](../coursework/evidence/human-eval-blind-sheet.csv) và [human_eval_app.html](../../tools/research/human_eval_app.html) chuẩn bị sẵn cho người chấm độc lập đánh giá sai khác ngữ nghĩa mà chỉ số tự động bỏ sót.
- **Độ bền điều kiện thu & giọng nói:** Nhóm đã bổ sung phép đo 192 lượt ASR qua 4 mức SNR và 2 giọng/tốc độ tại [evaluation.md](../coursework/evaluation.md#3-độ-bền-nhận-dạng-tiếng-nói-dưới-nhiễu-nền-và-tốc-độ-nói-192-lượt); bước tiếp theo cần đối chiếu thêm với bản thu micro thật từ người học và người chấm chuyên môn.
- **Kiểm chứng hành trình xuyên stack & Mobile:** Chuỗi E2E sống (`Core + PostgreSQL + Keycloak + FastAPI`) đạt 6/6 bước tại [fullstack-e2e-smoke.json](../coursework/evidence/fullstack-e2e-smoke.json), kèm [video walkthrough trên Android Emulator](../assets/demos/demo-mobile-learning-journey.mp4).

Phương pháp ưu tiên học nhu cầu trước giải pháp tham khảo
[GOV.UK Service Manual](https://www.gov.uk/service-manual/user-research/start-by-learning-user-needs);
các lựa chọn Lyreo ở trên vẫn là giả thuyết giá trị học tập dài hạn cho tới khi có số liệu thử nghiệm trực tiếp từ người dùng.
