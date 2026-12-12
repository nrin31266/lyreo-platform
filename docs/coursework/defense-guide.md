# Bảo vệ Lyreo · CS2028

[Báo cáo](final-report.md) · [Prompt và kiểm chứng](ai-usage-log.md) · [Yêu cầu và phép thử](chapter-03.md)

## Chuẩn bị

Mở sẵn [bài soạn](../assets/screenshots/03a-lesson-builder.png), [bản xem trước](../assets/screenshots/04a-learner-preview.png), [lượt chấm mẫu](../assets/screenshots/04b-pronunciation-scored.png), [video Admin](../assets/demos/demo-ai-authoring-pronunciation.mp4), [video Mobile](../assets/demos/demo-mobile-learning-journey.mp4), [báo cáo E2E Smoke](evidence/fullstack-e2e-smoke.json) và [log CI](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820). Chạy trước `python3 tools/research/verify_coursework_evidence.py` để xác nhận toàn bộ 18 tệp minh chứng khớp SHA-256. Chuẩn bị bài đã xử lý, tài khoản demo đúng vai trò và thiết bị được phép thu. Kiểm tra âm lượng, quyền microphone, mạng và trạng thái dịch vụ. Đóng thông báo cá nhân, trang cấu hình, khóa dịch vụ và log có thông tin riêng.

Dùng *We called off the meeting* làm câu dẫn từ test. Khi thao tác, đọc đúng câu đang có trên màn hình. Nếu Mobile và Admin dùng hai bài khác nhau, giới thiệu rõ từng ví dụ. Không hứa bản nháp vừa tạo đã được phát hành cho người học.

## Phân vai đề xuất

| Người trình bày | Bản 15 phút | Bản 10 phút | Mốc bàn giao |
|---|---|---|---|
| Tú | 00–02 | 00–01 | Mở đầu bằng vấn đề nghe sót *off*, chọn bài và phát một câu |
| Sơn | 02–05 | 01–03 | So prompt chung với PE-06, tra cụm từ, phân biệt lưu nghĩa và ôn |
| Rin | 05–09 | 03–06 | Chọn nguồn, xem trước, thử phát âm, giải thích Core và FastAPI |
| Tú | 09–11 | 06–07 | Thử câu thiếu và câu thừa, giải thích mốc playback theo PE-10 |
| Sơn | 11–13 | 07–08 | Giải thích hai nghĩa và quyền riêng tư của bộ từ, mở kiểm thử |
| Rin | 13–15 | 08–10 | Phản biện PE-11, kết quả CI và giới hạn đánh giá |

**Tú mở đầu.** “Nếu bỏ sót *off*, em có thể nghe đúng gần hết câu mà vẫn hiểu sai việc có họp hay không. Em sẽ cho thấy người học quay lại đúng đoạn đó như thế nào.”

**Sơn chuyển ý.** “Để tra đúng nghĩa, bên em cần giữ cả cụm trong câu. Em mở prompt thật để chỉ ra chỗ yêu cầu dạng gốc và ngữ cảnh. Khi người học lưu nghĩa, hệ thống chưa ghi nhận một lần ôn.”

**Rin dẫn demo.** “Em sẽ đổi một tùy chọn trên cùng nguồn văn bản. Khi bật luyện nói, bài cần thêm âm thanh và mốc thời gian. Sau đó em dùng bài đã xử lý để mọi người theo dõi được bước xem trước và thử giọng.”

## Demo theo từng thao tác

1. **Tú** mở thư viện Mobile, chọn bài có audio, nghe một câu và phát lại. Chỉ vào vị trí lời đang chạy. Nếu player không mở được, dùng bản xem trước để giải thích mốc câu và nói rõ phần Mobile chưa trình diễn.
2. **Sơn** mở PE-06 và chuỗi `lexicalDetection`. Chỉ ra `surface_text` và `canonical_form`. Tra một mục có dữ liệu, phát âm, lưu vào bộ cá nhân. Nếu thiếu cụm, dùng mục đã chuẩn bị và giải thích vì sao không tự bịa nghĩa.
3. **Rin** mở trình soạn, chọn nguồn và hoạt động, giải thích kế hoạch xử lý. Chỉ trạng thái công việc và mở bản đã hoàn tất. Chọn một câu trong Shadowing Preview, nghe mẫu, mở thử phát âm, thu hoặc dùng mẫu được phép, nghe lại và gửi. Chọn một từ khi có kết quả. Phân biệt lượt Admin với điểm của Learner.
4. **Tú** vào Dictation, chép thiếu một từ, sửa lại rồi thử thêm từ cuối. Chỉ rõ gợi ý khác kết luận hoàn thành. Nếu thiếu thời gian, mở [bốn ca matcher](../../modules/lesson/src/test/java/com/lyreo/lesson/DictationProgressiveMatcherTest.java).
5. **Sơn** mở [kiểm thử lưu hai nghĩa](../../modules/vocabulary/src/test/java/com/lyreo/vocabulary/SavedVocabularyCollectionIT.java), tìm `batchSavedStatePersistsExactLexiconSensesAndIsPrivateToEachLearner`. Giải thích dữ liệu nào thuộc tài khoản.
6. **Rin** mở [LearnerShadowingIT](../../modules/speech-assessment/src/test/java/com/lyreo/speechassessment/LearnerShadowingIT.java), tìm ba lần xuất hiện `providerRaw`. Lần đầu thuộc fixture, hai lần sau kiểm tra kết quả đọc và dữ liệu lưu. Kết thúc bằng [CI](https://github.com/nrin31266/lyreo-platform/actions/runs/48912244820).

**Khi có sự cố.** Nếu mất mạng, chuyển sang MP4 đã tải sẵn. Nếu không có quyền thu, dùng tệp mẫu hợp lệ. Nếu provider chưa trả kết quả, giữ nguyên trạng thái chờ và mở ảnh lượt trước. Nếu mất cả thiết bị, mở mã kiểm thử cho nhánh đang trình bày. Nói chính xác bước vừa quan sát trực tiếp và bước dùng tư liệu.

**Câu kết.** “Điều nhóm kiểm tra được hôm nay là cách phần mềm tạo và bảo vệ một lượt học. Để kết luận người học tiến bộ, bước tiếp theo là cho họ dùng lại cụm từ trong một câu chưa từng gặp.”

## 4 câu hỏi phản biện trọng tâm từ hội đồng

Đây là bốn điểm giám khảo thường yêu cầu mở mã nguồn và dữ liệu gốc để giải thích trực tiếp tại buổi bảo vệ:

| Câu hỏi giám khảo | Tệp mở trực tiếp tại chỗ | Nội dung chốt |
|---|---|---|
| **1. Vì sao JSON hợp lệ vẫn có thể sai nghĩa?** | [translation-auto-audit.json](evidence/translation-auto-audit.json) và [translation-opus100-400.jsonl](evidence/translation-opus100-400.jsonl) | Chỉ dẫn + ví dụ giúp `C` đạt `74/100` đúng cấu trúc JSON & ID, nhưng kiểm toán vẫn bắt gặp `24/74` ca có lỗi bề mặt — tiêu biểu là `sample_id=389` lẫn chữ Hán (`"Justin đã缺席了两天。"`) và `sample_id=676` bịa `"VĐQG Đà Nẵng 2023"` trong JSON hoàn toàn hợp lệ. |
| **2. Bảo vệ câu đã duyệt khi AI trả sai ID như thế nào?** | [AuthoringContentGeneratorTest.java](../../modules/lesson/src/test/java/com/lyreo/lesson/AuthoringContentGeneratorTest.java) (`retryRequiresOriginalSentenceIdsAndRejectsRenumberedRows`) | Khi câu 1 đã duyệt và retry chỉ gửi câu 2, nếu mô hình đánh số lại thành ID `1`, Core từ chối ghi đè câu 1 và báo thiếu bản dịch câu 2. Ngoài ra worker phải còn lease hợp lệ lúc ghi checkpoint (`AuthoringIT`). |
| **3. Tránh trừ quota hai lần khi gửi lặp ra sao?** | [LearnerShadowingIT.java](../../modules/speech-assessment/src/test/java/com/lyreo/speechassessment/LearnerShadowingIT.java) · [V010 SQL](../../apps/core-service/src/main/resources/db/migration/V010__learner_platform_core.sql) · [fullstack-e2e-smoke.json](evidence/fullstack-e2e-smoke.json) | Bảng `learner_pronunciation_attempt` ràng buộc `UNIQUE(learner_id, idempotency_key)`. Gửi lại cùng khóa trả về cùng `attemptId` (`202`) và giữ nguyên quota đã đặt; nếu nhận dạng thất bại do không có giọng nói, ứng dụng báo *"Lượt chấm chưa bị trừ"*. |
| **4. Test nào kiểm tra logic hệ thống, phép đo nào đo chất lượng AI?** | [Bảng phân tách 4 tầng trong Báo cáo](final-report.md#phân-tách-kiểm-thử-logic-hệ-thống-và-đánh-giá-chất-lượng-ai) | Bộ `1.764` test CI + `smoke_fullstack_e2e.py` kiểm chứng ranh giới module, quyền sở hữu, retry và HTTP/DB thật (dùng mock/fixture AI). Chất lượng AI được đo riêng bằng `400` lượt OPUS-100, `192` lượt ASR đa nhiễu và công cụ chấm mù `human_eval_app.html`. |

## Phân công bảo vệ theo quyết định kỹ thuật & lỗi đã xử lý

| Thành viên | Quyết định kiến trúc trình bày | Ca lỗi thực tế đã xử lý & kiểm thử đối chiếu |
|---|---|---|
| **Nguyễn Văn Rin · 23IT231** | Tách Core Modular Monolith (Spring Modulith + PostgreSQL durable lease) khỏi FastAPI stateless execution (`D-001`, `D-004`, `D-015`) | Chặn rò `providerRaw` vào `detail_json` (`LearnerShadowingIT`), chặn YouTube pre-roll ad làm lệch highlight/cắt sớm câu ([5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad)), sửa `expo/fetch` FormData khi upload `.m4a` |
| **Hồ Văn Sơn · 23IT235** | Phân tách `Lexicon` (từ điển dùng chung) khỏi `Vocabulary` (card cá nhân hóa theo từng `lexiconSenseId`) | Xử lý race condition phát âm từ điển ([4e7324f](https://github.com/nrin31266/lyreo-platform/commit/4e7324f)), tách duyệt lật thẻ khỏi chấm SRS qua 5 vòng phản hồi ([afb923f](https://github.com/nrin31266/lyreo-platform/commit/afb923f), [9c04497](https://github.com/nrin31266/lyreo-platform/commit/9c04497)), bổ sung retry Guess Word ([6eef3f2](https://github.com/nrin31266/lyreo-platform/commit/6eef3f2)) |
| **Huỳnh Tuấn Tú · 23IT293** | Chuẩn hóa 3 chế độ luyện bài học và tách tiến độ gợi ý Dictation phía server khỏi việc hoàn tất bài | Xử lý đồng bộ tiến độ câu & karaoke khi người học gõ thiếu/thừa từ ([794dbed](https://github.com/nrin31266/lyreo-platform/commit/794dbed)), chuẩn hóa luồng điều hướng 5 tab & filter thư viện bài học ([06437e1](https://github.com/nrin31266/lyreo-platform/commit/06437e1)) |

## 40 câu hỏi luyện phản biện

### Vấn đề và yêu cầu · Tú

1. **Vì sao mở đầu bằng một từ bị thiếu?** Một lỗi nghe rất nhỏ có thể đảo ý nghĩa. Đây là ví dụ để giải thích giá trị của việc giữ câu và mốc phát cùng nhau.
2. **Ai là người dùng chính?** Người học tự luyện nhận phản hồi. Người biên soạn kiểm soát chất lượng nguồn và nội dung trước khi đưa vào học.
3. **Nhóm đã chứng minh nhu cầu chưa?** Nhóm phân tích [chín bài viết công khai](../product/discovery.md) về khó khăn nghe và chép. Chúng giúp đặt câu hỏi kiểm tra thiết kế, chưa đo tác động của Lyreo trên người dùng.
4. **Tại sao không chỉ mở phụ đề?** Phụ đề giúp hiểu ngay nhưng lộ toàn bộ câu. Gợi ý theo tiền tố cho phép nghe lại phần còn thiếu trước khi xem hết.
5. **Đo hiệu quả thế nào?** Cho người học gặp lại cụm trong câu khác sau một ngày, so kết quả với nhóm điều kiện xem cả câu và ghi nhận người bỏ dở.

### Prompt Engineering · Sơn

6. **Thay đổi quan trọng nhất trong prompt là gì?** Ràng buộc phạm vi nhiệm vụ, câu nguồn và hình dạng kết quả. Có thể chỉ trực tiếp ba phần trong [hai prompt Java](ai-usage-log.md#hai-prompt-từ-mã-nguồn).
7. **Có phải mọi prompt đều đếm từ 0?** Factory dùng chỉ số từ 0. Trình soạn Admin truyền ID câu từ 1, giữ ID gốc kể cả khi chỉ gửi lại một phần bài.
8. **Prompt nào có thể tái tạo nguyên văn?** Nhật ký có [trích đoạn trao đổi gốc](ai-usage-log.md#trích-đoạn-trao-đổi-trong-quá-trình-phát-triển) từ ba công cụ và hai prompt Java có lệnh in trực tiếp. Phần PE là bài tập viết prompt.
9. **Khi nào dùng few-shot?** Khi mô tả bằng lời còn mơ hồ. PE-10 dùng hai ví dụ phân biệt thiếu từ với thừa từ.
10. **Context Engineering có làm prompt dài hơn không?** Có thể ngắn hơn. Với lỗi lưu nghĩa, cung cấp đúng quy tắc sở hữu dữ liệu và test hai nghĩa hữu ích hơn đưa toàn bộ repo.
11. **Vì sao không yêu cầu model tự tạo câu luyện ngữ pháp?** Chú thích giải thích câu đang học. Bài luyện cần nguồn câu hỏi và đáp án do ngân hàng quản lý.
12. **Thêm ví dụ có giúp không?** Trong [phép thử dịch](ai-usage-log.md#đối-chứng-prompt-dịch-câu), C khớp cấu trúc 6/8 so với 0/8 ở B. C cũng đổi táo thành chuối và làm hỏng hai chuỗi JSON. Ở [lần mở rộng](evaluation.md) C đạt 74/100 về cấu trúc. Hai chỉ số tự động xếp hạng khác nhau trên 60 câu chung.
13. **Agent Reach và Context7 giúp gì?** Tìm mã nguồn gốc và tài liệu thư viện. Ví dụ khi kiểm tra Modulith, vẫn cần đọc test dự án để biết quy tắc nào đang chạy.

### Kiến trúc · Rin

14. **Vì sao Modular Monolith?** Nhóm giữ phần nghiệp vụ trong một đơn vị triển khai để giảm chi phí vận hành và dùng giao dịch chung. Ranh giới được kiểm tra tự động.
15. **Tại sao vẫn tách FastAPI?** Thư viện xử lý giọng nói dùng môi trường Python. Core giữ quy tắc và trạng thái để lỗi thực thi AI không chuyển quyền quyết định nghiệp vụ.
16. **Spring Modulith phát hiện gì?** Ví dụ vòng phụ thuộc và truy cập phần nội bộ trái quy tắc. Phạm vi phụ thuộc cấu hình module.
17. **Vì sao dùng PostgreSQL cho job?** Nhóm cần lưu tiến độ, nhận việc và thử lại gắn với dữ liệu nghiệp vụ. Theo dõi thời gian chờ trước khi thêm hạ tầng khác.
18. **Nếu hai worker cùng hoàn tất?** Worker phải chứng minh còn quyền ghi. Xem ca mất lease trong [AuthoringIT](../../apps/core-service/src/test/java/com/lyreo/database/LessonAuthoringIT.java).
19. **Nếu mất SSE thì sao?** Giao diện đọc lại snapshot bằng HTTP và dùng polling dự phòng. Không gửi lại lệnh tạo công việc.
20. **Vì sao không gọi TTS mọi lúc?** Tốn thời gian và tài nguyên khi chỉ cần văn bản. So hai test trong [PlannerTest](../../modules/lesson/src/test/java/com/lyreo/lesson/LessonBuildPlannerTest.java).
21. **Khi nào cân nhắc tách thêm dịch vụ?** Khi có đo đạc về nút thắt hoặc nhu cầu triển khai, cô lập lỗi hay mở rộng độc lập đủ lớn để bù chi phí đồng bộ.

### AI và kiểm chứng · Sơn và Rin

22. **JSON đúng thì bài đã đúng chưa?** Chưa. “Gọi điện” là cách dịch sai trong câu mẫu dù có thể nằm trong JSON đúng định dạng.
23. **Confidence cao có đủ để duyệt?** Chưa có dữ liệu hiệu chuẩn. Người duyệt cần xem lại câu gốc và nghĩa.
24. **Hai test factory chứng minh gì?** Một số chuỗi bắt buộc có trong prompt, ví dụ chỉ dẫn không sinh câu hỏi. Test không gọi mô hình.
25. **Phát hiện thiếu sót trong tài liệu AI bằng cách nào?** So sơ đồ cũ với [enum trạng thái](../../platform/jobs/src/main/java/com/lyreo/platform/jobs/domain/BackgroundJobStatus.java). Sơ đồ cũ đưa bước nhận việc thành trạng thái riêng.
26. **Tại sao không chỉ ẩn providerRaw trên UI?** Trường vẫn có thể được ghi vào cơ sở dữ liệu. Kiểm thử cần đọc dữ liệu đã lưu.
27. **Xóa mọi trường thô có an toàn hơn không?** Phải xét vai trò. Admin tạo lượt thử có nhu cầu chẩn đoán riêng. Learner nhận dữ liệu phục vụ học tập.
28. **Điểm phát âm cao có chứng minh model chính xác?** Một lần chấm chỉ cho biết kết quả của bản thu đó. Phép đo WER kiểm tra bản lời, không kiểm tra điểm âm vị. Cần đối chiếu với người chấm độc lập trên nhiều bản thu.

### Kiểm thử và dữ liệu · Tú và Rin

29. **Vì sao báo cáo có hai tổng số test?** CI và local là hai lần chạy. CI trên `95da63e` có thêm một Jest đạt và ít hơn sáu Python đạt.
30. **Tám ca bị bỏ qua có được tính đạt không?** Không. Log CI ghi sáu ở AI và hai ở importer. Không gán chung nguyên nhân khi chưa có lý do từng ca.
31. **Kiểm thử tích hợp khác demo thế nào?** Có thể chủ động tạo trạng thái như mất lease hoặc sai chủ sở hữu. Demo giúp quan sát thao tác thực và chất lượng tương tác.
32. **Tại sao phải thử thu lần thứ hai?** Dữ liệu thời lượng và trạng thái từ lần trước có thể đến muộn. [Test media](../../apps/mobile/src/test/media-components.test.tsx) mô phỏng tình huống này.
33. **Vì sao chặn ví âm chưa đủ?** Nếu sổ vẫn âm thì tổng giao dịch lệch số dư. V021 có giao dịch bù và khóa tránh ghi trùng.

### Trách nhiệm nhóm · Cả nhóm

34. **Ai phụ trách phần nào?** Tú trình bày thư viện và Dictation, Sơn trình bày Lexicon và Vocabulary, Rin trình bày Core, AI và tích hợp. Mở bảng commit trong [báo cáo](final-report.md).
35. **Một điểm bàn giao giữa hai thành viên?** Giao diện chép câu cần dùng kết quả matcher từ server. Hai phía phải thống nhất thời điểm hiện gợi ý và ghi nhận hoàn tất.
36. **Minh chứng thay đổi sau review?** Mở [4e7324f](https://github.com/nrin31266/lyreo-platform/commit/4e7324f) hoặc [9c04497](https://github.com/nrin31266/lyreo-platform/commit/9c04497), chỉ ra thay đổi trong implementation và test đi kèm.
37. **Vì sao không chia tỷ lệ theo số commit?** Một commit có thể gồm cả một luồng, trong khi nhiều commit chỉ tinh chỉnh giao diện. Dùng sản phẩm bàn giao và khả năng giải thích để bổ sung.

### Giới hạn và hướng tiếp theo · Cả nhóm

38. **Có thể khẳng định chạy production ổn định chưa?** Chưa có đo tải dài hạn và diễn tập phục hồi trong hồ sơ. Nhóm đã [đo tải NLP cục bộ](evaluation.md) nhưng chưa đo các đường đi qua Core, database và nhà cung cấp AI.
39. **Điều gì có thể làm nhóm đổi thiết kế gợi ý?** Nếu người học hoàn tất nhanh hơn nhưng nhận diện cụm kém hơn trong câu mới, cần xem lại mức tiết lộ đáp án.
40. **Nếu chỉ có thêm một tuần?** Ưu tiên người chấm song ngữ độc lập, kiểm tra các lỗi ngữ nghĩa và quan sát một lượt học có sự đồng ý. Báo cáo cả ca sai và giới hạn mẫu.
