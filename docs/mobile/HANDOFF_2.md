# Mobile · Bàn giao đợt 2

**Mốc đối chiếu:** [main · 4b58ad7](https://github.com/nrin31266/lyreo-platform/commit/4b58ad7373e539160bf816d28d4e8aa1705ae42a), 13/12/2026. Giữ nguyên [27 gói việc ban đầu](HANDOFF_AND_BACKLOG.md). Sáu gói dưới đây là **đề xuất tiếp theo**, không phải danh sách tính năng đã phát hành. Có mã trên nhánh chính không đồng nghĩa đã nghiệm thu trên thiết bị.

Tại thời điểm bàn giao, nhóm đang xử lý luồng vào ứng dụng, đăng nhập/đăng ký, onboarding, quản lý từ đã lưu và các bản sửa Core, AI, Admin. Việc kiểm thử trên thiết bị vẫn thuộc **MOB-27**. Khi tiếp nhận, đối chiếu bản đã ghép trước khi sửa lại cùng một luồng.

| Mã | Ưu tiên | Kết quả người học nhận được | Phụ trách chính | Phụ thuộc |
|---|---|---|---|---|
| MOB-28 | P0 | Chủ động bật hoặc tắt lời nhắc học qua push | Core Notification + Mobile | MOB-02, MOB-03, MOB-22, MOB-23 |
| MOB-29 | P1 | Bấm thông báo để mở đúng nội dung được phép xem | Mobile + Core + Admin | MOB-18, MOB-19, MOB-22, MOB-28 |
| MOB-30 | P0 | Dừng phát bản thu đúng hạn trên máy và máy chủ | Mobile Media + Core Speech | MOB-03, MOB-04, MOB-09, MOB-26 |
| MOB-31 | P1 | Đổi thiết bị và tiếp tục đúng phiên đang học | Core Curriculum + các mô-đun học + Mobile | MOB-12–13, MOB-15–16, MOB-18–20 |
| MOB-32 | P1 | Phân biệt thời gian học thực với dữ liệu chưa đo | Core Analytics + Mobile + Admin | MOB-20, MOB-24 |
| MOB-33 | P0 | Phát hiện lỗi bản phát hành và dừng phát hành khi cần | QA + vận hành + Mobile + Core/AI | MOB-27; các gói có trong bản phát hành |

**Thứ tự:** làm MOB-28 và MOB-30 song song. MOB-29 có thể thử từ hộp thư trước khi bật push; chốt hợp đồng đăng ký và mã tra cứu của MOB-28 trước. MOB-31 và MOB-32 độc lập. Chuẩn bị phép đo MOB-33 từ đầu nhưng chỉ chốt khi có bằng chứng trên bản tích hợp. P0 là điều kiện trước khi bật chức năng tương ứng, không buộc phát hành mọi tính năng cùng lúc.

## MOB-28 · Thông báo đẩy có sự đồng ý

**Đã có:** [Admin](../../apps/admin-web/src/pages/notifications/notifications.api.ts) chọn nhóm và giờ công bố. [Core](../../modules/notification/src/main/java/com/lyreo/notification/application/LearnerNotificationService.java) có thể lưu tin `PUBLISHED` với `published_at` trong tương lai. [Truy vấn hộp thư](../../modules/notification/src/main/java/com/lyreo/notification/infrastructure/persistence/JdbcLearnerNotificationRepository.java) xét nhóm người nhận, giờ công bố và hạn mỗi khi liệt kê, đếm hoặc đánh dấu đã đọc. Đến giờ, tin tự hiện ở lần truy vấn tiếp theo, không cần Admin bấm **Publish** lần nữa. Nếu chỉ gắn push vào nút này, tin hẹn giờ sẽ được gửi sớm hoặc bị bỏ sót. [Mobile](../../apps/mobile/src/features/notifications/use-unread-notifications.ts) tải lại số chưa đọc khi màn hình được chọn, chưa nhận push.

**Thử nghiệm đầu tiên:** chỉ gửi `STUDY_REMINDER` cho người đã chủ động bật nhắc học và thuộc đúng nhóm được chọn (`FREE`, `PLUS` hoặc danh sách `SELECTED`). Không gửi đại trà (`ALL`) hay quảng cáo (`PROMO`).

- **Mobile:** giải thích lợi ích trước khi xin quyền trong Cài đặt, cho phép tắt và đặt giờ yên lặng theo múi giờ. Từ chối vẫn dùng được hộp thư. Chọn thư viện tương thích bản Expo hiện tại, cấu hình bản dựng native và tách môi trường thử nghiệm/phát hành.
- **Core:** đăng ký, thay token và thu hồi theo từng bản cài đặt, lấy chủ sở hữu từ phiên xác thực. Mã hóa token khi lưu, không trả về cho Admin hay ghi vào log. Mỗi bản cài chỉ có một liên kết đang hoạt động. Khi đăng xuất, đổi người dùng hoặc khóa tài khoản, hủy liên kết; nếu mất mạng, không để lần đăng nhập sau kích hoạt lại đăng ký của người trước.
- **Lịch gửi:** Core quét tin đến hạn, kể cả sau khi khởi động lại, rồi đưa vào hàng đợi PostgreSQL theo [giao thức job](../architecture/background-jobs.md). Chống trùng theo cặp mã thông báo và mã bản cài đặt. Trước mỗi lượt gửi hoặc thử lại, kiểm tra tin còn công bố, đã đến giờ, chưa hết hạn và chưa đọc. Đối chiếu lại nhóm hoặc danh sách người nhận hiện tại, chủ tài khoản liên kết với thiết bị, token, sự đồng ý và giờ yên lặng.
- **Dịch vụ gửi:** so sánh chi phí, quyền truy cập dữ liệu và cách xử lý biên nhận trước khi chọn. Chỉ thử lại lỗi tạm thời với số lần giới hạn; vô hiệu hóa token không còn hợp lệ. Khóa gửi chỉ đặt ở máy chủ, không đưa vào `EXPO_PUBLIC_*`. Chỉ gửi lời nhắc chung và mã tra cứu, không đưa điểm, câu hỏi, bản thu hoặc tên học viên lên màn hình khóa.

**Nghiệm thu:** hẹn giờ rồi không mở Admin nữa. Không gửi trước giờ, không bỏ sót khi đến giờ, không gửi lại tin đã được nhà cung cấp chấp nhận khi chạy lại job. Hủy lịch, đổi nhóm, hết hạn hoặc đổi chủ thiết bị trong lúc chờ thì bỏ lượt gửi không còn hợp lệ. Trên Android và iOS thật, thử cho phép, từ chối, thu hồi, thay token, đăng xuất khi mất mạng và đổi tài khoản. Tắt dịch vụ push vẫn đọc được hộp thư.

**Bằng chứng:** biên nhận chấp nhận yêu cầu từ nhà cung cấp không chứng minh thiết bị đã nhận hay hiển thị push. Xác minh riêng trên máy thật. Cả hai đều không thay đổi trạng thái đã đọc trong Core.

## MOB-29 · Một đường mở cho hộp thư và push

**Đã có:** [notificationDestinations](../../apps/mobile/src/features/notifications/notification-api.ts) mở màn hình theo loại. Ví dụ, lời nhắc học mở tab học chung. [Hợp đồng hiện tại](../architecture/http-api-contract.md#learner-announcements) chưa chỉ đích cụ thể của từng thông báo.

- **Admin + Core:** đề xuất đích có kiểu, chẳng hạn mục lộ trình hoặc bài học, thay vì URL tự do. Kiểm tra khi soạn, công bố và khi người học mở. Bổ sung truy vấn theo mã thông báo có cùng điều kiện hiển thị với hộp thư; không phải dò từng trang.
- **Mobile:** dùng chung bộ điều hướng cho hộp thư, ứng dụng đang mở, chạy nền hoặc vừa khởi động. Đợi xác thực và onboarding, xác nhận lại quyền với Core rồi dùng [bộ mở lộ trình](../../apps/mobile/src/features/curriculum/curriculum-launcher.ts). Không dùng dữ liệu push làm bằng chứng về quyền truy cập.

**Nghiệm thu:** bấm hai lần chỉ mở một màn; nút quay lại không tạo vòng lặp. Tin cũ vẫn đi theo loại. Đích hết hạn, bị gỡ hoặc thuộc tài khoản khác không lộ nội dung. Khi không mở được, quay về hộp thư và cho thử lại nếu mất mạng. Giữ thao tác “Đánh dấu đã đọc” độc lập. Nhận push không tự đánh dấu đã đọc. Đối chiếu lại số chưa đọc trên thiết bị thứ hai.

## MOB-30 · Hạn lưu bản thu và quyền riêng tư

**Tại mốc `4b58ad7`:** [V010](../../apps/core-service/src/main/resources/db/migration/V010__learner_platform_core.sql) đặt hạn mặc định 24 giờ từ lúc tạo lượt thu. [Core](../../modules/speech-assessment/src/main/java/com/lyreo/speechassessment/application/LearnerPronunciationAttempts.java) từ chối cấp âm thanh từ mốc `expiresAt`. Khi đó Mobile tính 24 giờ từ lúc tải, nên bản sao tải sát hạn có thể còn hiệu lực sau hạn máy chủ. Chưa có bằng chứng người dùng đã nghe lại trái phép.

**Đã sửa trong đợt này:** [trình phát](../../apps/mobile/src/features/lessons/shadowing/use-shadowing-attempt-player.ts) ở màn luyện và lịch sử cùng [bộ nhớ đệm](../../apps/mobile/src/media/audio-cache.ts) đã dùng `expiresAt` của Core làm hạn tuyệt đối. Tải lại không kéo dài hạn. Khi nạp lại chỉ mục, ứng dụng dọn bản thu hết hạn hoặc thiếu hạn đáng tin cậy và thử lại nếu xóa tệp thất bại. Chặn phát và xóa tệp là hai việc khác nhau: khi hệ điều hành tạm dừng hoặc đóng ứng dụng, không thể cam kết tệp biến mất đúng giây hết hạn.

- **Mobile + QA:** trên Android và iOS thật, tải sát hạn, phát qua mốc hết hạn, đưa app ra nền, đóng rồi mở lại, thử lệch giờ máy và mất mạng. Kiểm tra cả màn luyện và lịch sử. Đăng xuất giữa lúc tải rồi đổi tài khoản để kiểm tra tệp từ phiên cũ không xuất hiện lại sau [dọn phiên](../../apps/mobile/src/api/full-purge.ts).
- **Core + vận hành:** ghi rõ thời hạn riêng cho âm thanh, điểm và dữ liệu chẩn đoán của người học, không mặc định áp dụng chính sách [lượt thử Admin](../requirements/lesson.md#fr-lsn-006a--admin-pronunciation-pilot). Trên kho thử nghiệm, đối chiếu thời điểm API ngừng cấp âm thanh với thời điểm tác vụ `purgeExpired` xóa đối tượng. Kiểm tra cả lần xóa lỗi rồi chạy lại. [Kiểm thử Core](../../modules/speech-assessment/src/test/java/com/lyreo/speechassessment/LearnerShadowingIT.java) đã kiểm tra việc giữ điểm sau khi dọn WAV, chưa thay thế bằng chứng trên kho thực.

**Nghiệm thu:** giữ P0 đến khi chốt chính sách và có bằng chứng không thể phát quá hạn, bản sao cục bộ được dọn khi ứng dụng hoạt động lại, đối tượng trên kho đã được xóa và điểm hợp lệ vẫn xem được. Chỉ dùng mẫu thử có sự đồng ý, ghi mốc thời gian và kết quả thay vì đính kèm giọng thật.

## MOB-31 · Tiếp tục phiên học trên thiết bị khác

**Đã có:** [ContinueLearningView](../../modules/curriculum/src/main/java/com/lyreo/curriculum/domain/ContinueLearningView.java) chỉ mục trong lộ trình. [Bản nháp bài làm](../../apps/mobile/src/features/assessment/assessment-draft-store.ts) giữ vị trí và cờ câu hỏi trên máy. Mở đúng mục chưa bảo đảm khôi phục đúng phiên của thiết bị trước.

- **Core:** ưu tiên phiên Ngữ pháp, TOEIC và Từ vựng đã lưu. Mô-đun sở hữu phiên xác nhận người học, trạng thái, phiên bản và phạm vi bài. Curriculum chỉ tham chiếu phiên hợp lệ qua API của mô-đun; không sao chép đáp án hay chấm lại. Nếu có nhiều phiên phù hợp, cho người học chọn thay vì đoán.
- **Mobile:** phân biệt “Tiếp tục phiên” và “Làm mới”. Nêu rõ dữ liệu chưa đồng bộ chỉ còn trên máy ban đầu. Khi xung đột phiên bản, tải trạng thái mới rồi xử lý khác biệt, không tự ghi đè. Không đặt lại thời gian thi khi chuyển máy; nếu Core chưa xác nhận được thời gian còn lại thì chưa mở lại bài thi tính giờ.

**Nghiệm thu:** mở trên máy A, lưu, tiếp tục trên B rồi gửi muộn từ A. Không mất đáp án đã xác nhận, không tạo phiên mới ngoài ý muốn, không cộng thưởng hai lần. Kiểm tra phiên hết hạn, đã nộp, đổi gói và hai mục cùng tham chiếu một bài nhưng khác phạm vi. Không khôi phục chéo tài khoản.

## MOB-32 · Thời gian học có thể kiểm chứng

**Khoảng trống:** [Admin](../../apps/admin-web/src/pages/learners/LearnerProgressPage.tsx) hiển thị phút từ `studySeconds`. [Bộ tổng hợp Analytics](../../modules/analytics/src/main/java/com/lyreo/analytics/infrastructure/persistence/JdbcAnalyticsProjectionRepository.java) cộng số hoạt động nhưng các đường ghi đã rà chưa cộng thời lượng vào `learner_daily_activity.study_seconds`. Không diễn giải giá trị mặc định bằng 0 thành “không học”.

- **Trước khi đo:** Admin và Mobile ẩn số phút chưa có căn cứ hoặc ghi “Chưa có dữ liệu”. Không suy thời gian từ số bài, XP hay giờ mở app.
- **Sau khi thống nhất cách đo:** Mobile chỉ gửi mã phiên và khoảng thời gian hoạt động cần thiết, tạm dừng khi ứng dụng chạy nền hoặc người dùng ngừng tương tác. Core xác minh phiên, giới hạn khoảng hợp lệ, hợp nhất khoảng chồng lấn và chống ghi trùng. [Analytics](../../modules/analytics/src/main/java/com/lyreo/analytics/application/LearningAnalyticsListener.java) chỉ tổng hợp theo UTC. Không ghi nội dung câu trả lời, phím bấm hoặc bản thu. Không thay đổi luật streak hay phần thưởng.

**Nghiệm thu:** đối chiếu trên cùng bộ dữ liệu có ngày chưa đo, ngày đo được 0, phiên qua nửa đêm UTC, hai thiết bị đồng thời và gửi lại sau mất mạng. Số liệu ngày/tuần trên Admin và Mobile khớp khi dùng chung quy tắc làm tròn; lịch sử thiếu dữ liệu vẫn hiển thị đúng tình trạng.

## MOB-33 · Điều kiện phát hành và phát hiện lỗi

**Đã có:** [CI](../../.github/workflows/ci.yml) kiểm tra mã, test và bản dựng web. [Cấu hình Mobile](../../apps/mobile/eas.json) có development và production. [Compose](../../compose.prod.yml) có kiểm tra sức khỏe dịch vụ. Chúng không thay thế MOB-27 hoặc chứng minh chất lượng AI.

- **QA + vận hành:** dùng kết quả MOB-27 làm mốc, thêm kiểm tra lặp lại trên bản dựng gần phát hành với dữ liệu thử riêng. Ghi mã commit, phiên bản app, loại máy, hệ điều hành và mạng; so sánh khởi động, chuyển màn, cuộn, phát audio và lỗi ứng dụng trên cùng cấu hình. Chốt ngưỡng từ số đo theo [OQ-003](../requirements/open-questions.md#oq-003--nfr-targets-and-success-metrics), không đặt chỉ tiêu tùy ý.
- **Kiểm tra trước triển khai:** tại mốc đối chiếu, [bộ kiểm tra cấu hình](../../scripts/verify-prod-env.sh) vẫn báo đạt với dữ liệu giả khi thông tin xác thực của cùng một ứng dụng ở Core và Keycloak không khớp. Bổ sung kiểm tra để chặn cấu hình thiếu hoặc lệch, kiểm thử cả trường hợp khớp. Chỉ báo tên mục lỗi, không in giá trị hay đính kèm tệp cấu hình.
- **Phục hồi:** chưa thấy bằng chứng diễn tập khôi phục toàn hệ thống trong kho mã. Tách [môi trường triển khai](../../infra/docker/README.md) khỏi dev, diễn tập phục hồi cơ sở dữ liệu ứng dụng, Keycloak và các đối tượng R2 tương ứng trên môi trường cô lập với dữ liệu thử. Kiểm tra đăng nhập, tiến độ và phát nội dung còn hạn; bảo đảm không mở lại bản thu hết hạn. Ghi thời điểm dữ liệu phục hồi được, thời gian gián đoạn và kết quả đối chiếu, không đưa bản sao lưu vào nhật ký.
- **Core + AI:** theo dõi mã lỗi, thời gian phản hồi và ID liên kết cho Tutor, Shadowing và push. Tách kết quả giả lập khỏi nhà cung cấp thật. Theo dõi quyết định gửi push tại Core, không chuyển token sang AI Service. Không ghi prompt, dữ liệu nhận diện, token hay âm thanh. Dùng mẫu tổng hợp được phép và ngân sách đã duyệt cho kiểm tra dịch vụ thật. Chưa có quyền hoặc thiết bị thì ghi “chưa kiểm chứng”.
- **Nghiệm thu:** chạy thử sự cố dịch vụ, xác nhận người học không bị trừ hạn mức hai lần khi gửi lại và còn đường tiếp tục khi push tắt. Diễn tập tắt tính năng gặp lỗi và quay lại bản tương thích. Không phát hành khi một điều kiện P0 của tính năng sắp bật còn thiếu bằng chứng.

## Nhật ký quyết định khi tiếp nhận

| Phát hiện | Quyết định |
|---|---|
| Handoff cũ từng đề xuất ghép ngữ cảnh vào câu hỏi và mô tả chưa có API kiểm tra từ đã lưu. | Dùng `context` của [Tutor](../../modules/chat/src/main/java/com/lyreo/chat/api/EnglishTutorController.java) và [truy vấn trạng thái theo lô](../../modules/vocabulary/src/main/java/com/lyreo/vocabulary/api/VocabularyController.java) đã có. Không tạo API trùng. |
| [SSE tác vụ](../architecture/background-jobs.md#progress-and-consumers) dành cho Admin, không lưu lịch sử gửi push. | Không mở luồng Admin cho người học. Hộp thư Core vẫn là nguồn xác nhận sau khi chạm thông báo. |
| [FastAPI](../../apps/ai-service/app/main.py) xử lý Tutor và chấm phát âm theo các nhánh khác nhau. | Không suy ra Azure đã chạy hoặc chắc chắn bị giả lập chỉ từ `runtime_mode` hoặc `/health`. Đối chiếu kết quả từng lần gọi theo [ranh giới AI](../architecture/ai-execution.md). |
| Số migration trong kế hoạch cũ đã được sử dụng. | Xem [thư mục Flyway](../../apps/core-service/src/main/resources/db/migration/) trước khi thêm migration; không sửa file đã áp dụng. |

Khi triển khai, cập nhật [yêu cầu](../requirements/analytics-notification-chat.md), [hợp đồng HTTP](../architecture/http-api-contract.md) và [cấu hình](../CONFIGURATION.md) đúng phạm vi thay đổi. Chạy `make validate`, `make typecheck`, `make test-frontend`, thêm `make verify-java` hoặc `make test-ai` theo tầng có sửa. Kết quả phải tách rõ kiểm thử tự động, thiết bị thật và dịch vụ thật.
