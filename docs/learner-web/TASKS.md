# Lyreo Learner Web · 32 gói triển khai và nghiệm thu

> **Lệnh cho phiên mới** — Đọc [AGENTS.md](../../AGENTS.md) và file này. Làm tuần tự từ gói chưa xong đầu tiên đủ điều kiện. Đọc code Mobile và Core tương ứng, tự lập kế hoạch, triển khai xuyên tầng, kiểm thử, ghi bằng chứng, tick rồi tiếp tục ngay. Đừng dừng sau một gói để xin duyệt lại. Làm đến khi hoàn thành cả 32 gói hoặc không còn việc độc lập có thể làm.

**Bắt đầu tại [bảng tiến độ](#queue)** · [Cách chạy](#run) · [Chuẩn nghiệm thu](#gate) · [Đối chiếu Mobile](#parity) · [Luồng liên kết](#flows) · [Bàn giao](#log)

Mốc khảo sát ban đầu `ca412004`, ngày 21/12/2026. Ứng dụng `apps/learner-web` đang được lên kế hoạch. Các gói dưới đây mô tả đích cần đạt. Tại phiên triển khai, kiểm tra lại HEAD, thay đổi chưa commit và hợp đồng đang áp dụng. Tài liệu này quản lý công việc. [Bản đồ tài liệu](../README.md) và [quy tắc tài liệu](../DOCUMENTATION.md) chỉ nơi quyết định nghiệp vụ, kiến trúc và hợp đồng.

<a id="queue"></a>
## 1. Bảng tiến độ

Mỗi dòng là **một ô duy nhất** cho một gói. Bấm mã để tới hướng dẫn. Số trong ngoặc là phụ thuộc bắt buộc, ví dụ `03, 05` nghĩa là WEB-03 và WEB-05. Đọc từ trên xuống. Tính tiến độ bằng số dòng đã tick để phiên sau không phải tin vào bộ đếm ghi tay.

### Đợt 1 · Nền tảng

- [ ] [WEB-01](#web-01) · Kiểm kê, kiến trúc, khởi tạo ứng dụng và CI (đầu tiên)
- [ ] [WEB-02](#web-02) · Hệ thống giao diện, điều hướng và thao tác bàn phím (01)
- [ ] [WEB-03](#web-03) · Đăng ký, đăng nhập, phiên và thiết lập ban đầu (02)
- [ ] [WEB-04](#web-04) · Dữ liệu, quyền lợi, lưu nháp và phục hồi lỗi (03)
- [ ] [WEB-05](#web-05) · Phát nội dung, YouTube, microphone và ghi âm (04)

### Đợt 2 · Từ điển và bài học

- [ ] [WEB-06](#web-06) · Tra cứu, phát âm và lưu đúng nghĩa từ mọi màn (05)
- [ ] [WEB-07](#web-07) · Khám phá, thư viện và tổng quan bài học (05)
- [ ] [WEB-08](#web-08) · Tạo và quản lý bài YouTube cá nhân (07)
- [ ] [WEB-09](#web-09) · Lesson Studio, Watch, Listen và phụ đề tương tác (06, 07)
- [ ] [WEB-10](#web-10) · Dictation, gợi ý và luyện lại câu khó (09)
- [ ] [WEB-11](#web-11) · Shadowing, chấm phát âm và so sánh bản thu (09)

### Đợt 3 · Từ vựng, ngữ pháp và luyện thi

- [ ] [WEB-12](#web-12) · Bộ từ, học thẻ và lịch ôn SRS (06)
- [ ] [WEB-13](#web-13) · Guess Word, các chế độ luyện từ và lịch sử (12)
- [ ] [WEB-14](#web-14) · Sổ từ cá nhân, bộ sưu tập, nhập xuất và ôn đến hạn (06, 12)
- [ ] [WEB-15](#web-15) · Ngữ pháp, phiên luyện tập và chữa bài (06)
- [ ] [WEB-16](#web-16) · Kho đề, phòng thi TOEIC và Parts 1–7 (15)
- [ ] [WEB-17](#web-17) · Chữa đề, phân tích TOEIC và luyện lại (16)

### Đợt 4 · Hành trình cá nhân

- [ ] [WEB-18](#web-18) · Học xuyên suốt lộ trình với năm loại nội dung (10, 11, 13, 15, 17)
- [ ] [WEB-19](#web-19) · Hồ sơ, tùy chọn, gói sử dụng và hộp thư (04, 05)
- [ ] [WEB-20](#web-20) · Tiến độ, thời gian học và sổ lỗi sai (10, 11, 13, 14, 15, 17)
- [ ] [WEB-21](#web-21) · Trang chủ, tiếp tục học và kế hoạch cá nhân (08, 18, 19, 20)
- [ ] [WEB-22](#web-22) · Sổ tay liên kết, đọc hiểu và luyện viết (09, 14, 15, 17)

### Đợt 5 · Động lực học và cửa hàng

- [ ] [WEB-23](#web-23) · Cấp độ, chuỗi học, nhiệm vụ, thành tựu và ví (04, 19)
- [ ] [WEB-24](#web-24) · Shop, giao dịch, kho vật phẩm và quản trị (23)
- [ ] [WEB-25](#web-25) · Theme, avatar, khung, hồ sơ và bộ sưu tập theo mùa (24)
- [ ] [WEB-26](#web-26) · Vật phẩm tiêu hao và bảo vệ chuỗi học (24)
- [ ] [WEB-27](#web-27) · Góc học tập, bạn đồng hành và Pomodoro (20, 25)

### Đợt 6 · Phản hồi và ủng hộ

- [ ] [WEB-28](#web-28) · Báo lỗi, đánh giá, góp ý và xử lý trong Admin (07, 14, 15, 17, 19, 24)
- [ ] [WEB-29](#web-29) · Trợ giúp, Donate, thông tin dự án và lịch sử cập nhật (02)

### Đợt 7 · Nghiệm thu toàn hệ thống

- [ ] [WEB-30](#web-30) · Đổi thiết bị, nhiều tab và khôi phục đúng phiên (01–29)
- [ ] [WEB-31](#web-31) · Hoàn thiện giao diện, hiệu năng, khả năng tiếp cận và bảo mật (30)
- [ ] [WEB-32](#web-32) · Kiểm thử xuyên hệ thống và bàn giao bản dựng (31)

<a id="run"></a>
## 2. Cách chạy và tiếp quản

1. **Khôi phục** — Đọc bảng và [bàn giao cuối file](#log), xem `git status --short`, diff, file mới, lịch sử liên quan. Tiếp tục phần dở sau khi đối chiếu code. Nếu bằng chứng cũ mất hiệu lực vì thay đổi sau đó, mở lại gói bị ảnh hưởng. Giữ nguyên thay đổi ngoài phạm vi.
2. **Chọn đúng một gói** — Mặc định làm theo số tăng dần, một agent. Ghi `IN_PROGRESS` và bước đầu tiên ở cuối file. Đọc các nguồn của gói, caller, test và các luồng liên quan. Lập kế hoạch ngắn, rà lại rủi ro, tự quyết chi tiết triển khai đảo ngược được. Quy trình duyệt từng MOB trong handoff cũ dành cho Mobile.
3. **Đối chiếu trước khi xây** — Theo từ route → màn hình → trạng thái, lưu tạm, media → request → Core controller, DTO, service, test → kết quả và màn kế tiếp. Thử Mobile khi có môi trường. Ghi những hành vi dễ sót và chỗ Web sẽ làm tốt hơn. Phân biệt điều đọc từ mã, điều đã chạy và điều chỉ là đề xuất.
4. **Triển khai trọn luồng** — Hoàn thiện cả dữ liệu, UI, phục hồi lỗi, test và tài liệu chủ quản. Nếu thiếu API, thêm đúng module, cập nhật các client bị ảnh hưởng. Mỗi gói tự hoạt động với các phụ thuộc đã có. Gói đến sau chịu trách nhiệm nối ngược và kiểm thử lại nơi gọi. Ví dụ WEB-06 lưu được ngay, WEB-14 bổ sung chọn bộ vào mọi nút lưu. Ẩn lối vào chưa hoạt động.
5. **Kiểm chứng** — Chuyển sang `VERIFYING`, chạy [chuẩn chung](#gate) và các ca riêng. Sửa lỗi, chạy lại phần bị ảnh hưởng, xem diff. Ghi bằng chứng trước, đổi đúng dòng `- [ ]` thành `- [x]` rồi **chuyển ngay sang gói kế tiếp**. Không tự commit, push, tạo PR hay triển khai ra ngoài khi chưa được giao.
6. **Khi vướng** — Thử khắc phục trong phạm vi, làm hết phần độc lập của gói. Nếu còn vướng, giữ ô trống, ghi `BLOCKED` kèm lỗi cụ thể, cách tái hiện, phần còn thiếu và điều kiện gỡ. Đi tiếp gói đủ phụ thuộc gần nhất, quay lại gói bị chặn khi có thể. Không tuyên bố xong nếu còn ô trống. Trước khi gián đoạn, ghi file đang sửa, lệnh cuối và bước tiếp theo.
7. **Phạm vi quyết định** — Khi chính sách sản phẩm, dữ liệu riêng tư, tiền, chi phí nhà cung cấp hoặc hợp đồng mâu thuẫn chưa có quyết định, tra [câu hỏi mở](../requirements/open-questions.md), cập nhật đúng nơi nếu cần và chỉ hỏi phần thực sự cần chốt. Ghi lỗi môi trường ở đây. Không tự mua dịch vụ, gửi tiền, vận hành thật hay xóa dữ liệu người dùng.

### Định hướng kỹ thuật và sản phẩm

- Web người học độc lập, dùng cùng tài khoản và dữ liệu học tập với Mobile. Ưu tiên làm việc lâu trên laptop, vẫn học đầy đủ bằng cảm ứng và màn hình hẹp. Mở thẳng nội dung bằng URL, Back/Forward đúng ngữ cảnh, thao tác nhanh bằng phím. Giữ toàn bộ hành vi Mobile đã xác minh trừ **AI Tutor/Chat và chat cộng đồng tạm hoãn trên Web**. Giữ AI tạo bài và chấm phát âm. Không xóa chức năng Chat hiện hữu ở client khác.
- Hướng mặc định cho vùng học sau đăng nhập là React, TypeScript, Vite, React Router, TanStack Query, Tailwind, shadcn/ui với component và token riêng, i18n EN/VI. Theo [manifest Admin](../../apps/admin-web/package.json) và lockfile khi chọn phiên bản tương thích. Ưu tiên công cụ hiện có. Thêm thư viện khi xác định được nhu cầu, kiểm tra tài liệu chính thức, license và chi phí tải. Phần SEO công khai quy mô lớn chưa được chốt.
- Core quản lý dữ liệu bền vững, quyết định quyền, điểm, hạn mức và giao dịch. AI Service thực thi capability theo [kiến trúc AI](../architecture/ai-execution.md). Dùng [kiến trúc hệ thống](../ARCHITECTURE.md), [HTTP](../architecture/http-api-contract.md), [jobs](../architecture/background-jobs.md) và [quy tắc xuất bản](../architecture/library-editorial.md). Kiểm tra [PRD](../product/prd.md) và [quyết định](../DECISIONS.md) khi mở rộng phạm vi. Cập nhật owner cùng thay đổi. Migration nối tiếp từ phiên bản mới nhất.
- Mỗi gói ghi rõ việc cần làm tốt hơn và tính năng bổ sung. Chủ động cải thiện thêm khi đã thấy khó khăn thực tế. Không thay phần đã giao bằng một bản demo. Những tính năng mới có tác động chính sách phải có quyết định trước khi kích hoạt. Giữ đường học miễn phí, tùy chọn tiếp cận và tính trung thực của điểm số. Kim cương là đơn vị duy nhất dùng trong Shop. Donate độc lập với Plus và Kim cương.

<a id="gate"></a>
## 3. Điều kiện tick mọi gói

- **Đủ nghiệp vụ** — Liệt kê điểm đối chiếu Mobile, thay đổi Web có thể quan sát và kết quả. Với tính năng mới, kiểm tra luồng gần nhất và quyền sở hữu. Chạy ca thành công, dữ liệu trống, tải chậm, lỗi rồi thử lại, quay lại/tải lại, hết quyền và gửi lặp khi liên quan. Kiểm tra dữ liệu sau khi mở lại từ Core. Không tick bằng mock, snapshot, build hoặc đọc code đơn thuần.
- **Trình duyệt** — Với mỗi gói có UI, chạy ứng dụng nối Core cục bộ bằng tài khoản thử, thao tác trực tiếp hoặc E2E. Xem ảnh và tương tác ở màn rộng, laptop, tablet và điện thoại, thử sáng/tối, EN/VI, chỉ bàn phím và cảm ứng. Kiểm tra focus, cuộn, độ tương phản, thông báo cho trình đọc màn hình, giảm chuyển động, zoom và nội dung dài. Ghi viewport, trình duyệt và kết quả thực. Dùng dữ liệu thử, không lưu thông tin nhạy cảm.
- **Tự động** — Đọc [chiến lược test](../TESTING.md), [Makefile](../../Makefile) và manifest hiện tại. Từ WEB-01 thiết lập package dự kiến `@lyreo/learner-web` với `typecheck`, `test`, `build`, kiểm thử trình duyệt bằng Playwright hoặc công cụ tương đương. Chạy test hồi quy đúng phần sửa và các lệnh package liên quan. Nếu đổi Core, chạy integration test module và kiểm tra kiến trúc. Kiểm tra Mobile/Admin khi đổi contract, `make test-ai` khi đổi AI, `make test-tooling` khi đổi validator.
- **Trước bàn giao** — Theo AGENTS.md, chạy `make validate` một lần trước khi kết thúc lượt làm việc hoặc `make check` cho thay đổi lớn và WEB-32, đã bao gồm validate. Chạy lại khi có thay đổi liên quan hoặc lỗi. Rà diff, status, file chưa được theo dõi và [ảnh hưởng tài liệu](../DOCUMENTATION.md#10-pr-documentation-impact-checklist). Chỉ ghi kết quả đã chạy. Phân biệt test giả lập, tích hợp Core thật, thiết bị thật và dịch vụ bên ngoài. Giữ log dài, ảnh QA và file sinh ra ngoài repo.

<a id="parity"></a>
## 4. Bản đồ đối chiếu Mobile

Đọc [handoff đầu](../mobile/HANDOFF_AND_BACKLOG.md), [đề xuất đợt 2](../mobile/HANDOFF_2.md) và [phiếu QA](../../apps/mobile/QA.md) theo hàng cần làm. Kiểm tra lại [route](../../apps/mobile/app), [mã Mobile](../../apps/mobile/src), [test dùng chung](../../apps/mobile/src/tests), thư mục `__tests__` của tính năng và [Core](../../modules). Trong các gói bên dưới, đường dẫn ngắn bắt đầu từ [features](../../apps/mobile/src/features) trừ khi đã ghi gốc khác. Tìm tên controller và các test liên quan trong module bằng `rg`. Cập nhật bảng nếu phát hiện thêm hành vi.

| Mốc đọc | Hành vi cần kiểm tra lại hoặc bổ sung | Gói chịu trách nhiệm |
| --- | --- | --- |
| MOB-01–05 | Token, ngôn ngữ, xác thực, cache, phiên bản bản ghi, media, quyền | 01–05 |
| MOB-06–10 và D-043 | Tìm bằng link, tạo riêng, chuyển hoạt động, tra từ, ba kiểu luyện, lịch sử | 06–11 |
| MOB-11–14 | Bộ chuẩn, thẻ cá nhân, Guess Word theo phiên bản, đổi mode, khôi phục | 12–14 |
| MOB-15–17 và D-042 | Study/Practice, đề ghim phiên bản, điều hướng, nghe và chữa bài | 15–17 |
| MOB-18–20 | Năm loại mục, tiếp tục đúng phạm vi, gợi ý khi mới học | 18, 21, 30 |
| MOB-21–24 | Nhiệm vụ, hộp thư, tài khoản, tiến độ, luyện bù | 19–21, 23 |
| MOB-25 | Hoãn giao diện Chat, giữ công cụ tra/lưu từ trong màn học | 06, 32 |
| MOB-26–27 | Xóa cache, liên kết chéo, QA còn thiếu | 04–05, 30–32 |
| MOB-28–33 | Đối chiếu đề xuất về thông báo, hạn bản thu, đổi thiết bị, thời gian và phát hành | 11, 19–20, 30–32 |
| Mở rộng Web | Notebook, Reading, Writing, Shop, trang trí, hỗ trợ, Donate và Admin | 22, 24–29 |

## 5. Hướng dẫn thực hiện từng gói

**Tra cứu trong phiên mới.** Kiểm tra công cụ đang có. Với API thư viện hoặc quyết định phụ thuộc phiên bản, dùng Context7 MCP để tìm đúng thư viện rồi đọc tài liệu theo manifest. Khi cần đọc nguồn công khai ngoài repo, dùng skill `agent-reach` và CLI nếu có, ưu tiên tài liệu gốc. Có thể kiểm tra bằng `agent-reach doctor --text` và `agent-reach check web --text`. Skill này không cần xuất hiện trong danh sách MCP. Nếu thiếu công cụ, dùng tài liệu chính thức và ghi điều chưa xác minh. Không gửi dữ liệu học, mã riêng hay cấu hình bí mật ra ngoài.

### Đợt 1 · Nền tảng

<a id="web-01"></a>
#### WEB-01 · Từ kiểm kê đến ứng dụng chạy được

- **Đọc** [Mobile](../../apps/mobile/README.md), [Admin](../../apps/admin-web/README.md), [workspace](../../pnpm-workspace.yaml), [CI](../../.github/workflows/ci.yml), [validator](../../tooling/repo_checks) và [cấu hình](../CONFIGURATION.md). Kiểm kê cả menu phụ, màn mở qua thông báo, route có tham số và thao tác nằm trong sheet.
- **Làm** Đối chiếu bản đồ ở mục 4 với source và test mới nhất. Gán mọi hành vi bị bỏ sót vào một trong 32 gói. Cập nhật PRD, quyết định kiến trúc, docs map và owner liên quan khi đưa Web vào thực hiện. Khởi tạo ứng dụng riêng, cấu hình môi trường công khai, route, API thử kết nối thật, i18n, build, lint, typecheck, test, E2E và hướng dẫn chạy từ checkout sạch.
- **Cải tiến** Tích hợp workspace, lệnh gốc, CI, kiểm tra biến môi trường, màu và dịch cho cả ba client. Giữ nguyên độ chặt của validator hiện tại. Cấu hình phục vụ bản dựng với URL sâu và chuyển tiếp API đúng nơi.
- **Thử** Cài theo lockfile, mở trực tiếp URL lồng của bản dựng rồi tải lại, kiểm tra trang không tồn tại và Core không sẵn sàng. Chứng minh CI phát hiện lỗi ở app mới và hai app cũ vẫn chạy kiểm tra.

<a id="web-02"></a>
#### WEB-02 · Giao diện và cách di chuyển

- **Đọc** [Theme Mobile](../../apps/mobile/src/theme), [route](../../apps/mobile/src/navigation), [i18n](../../packages/i18n/README.md), D-040 và bố cục Admin để nhận biết ranh giới.
- **Làm** Xây token ngữ nghĩa riêng, sáng/tối/theo hệ thống, typography tiếng Việt và IPA, trạng thái focus/disabled/error, form, dialog, thông báo, khung tải, empty state và trang lỗi. Tạo nền cho đổi theme và xem thử có hoàn tác ở WEB-25.
- **Cải tiến** Thanh bên thu gọn, menu tài khoản, điều hướng hẹp, tìm lệnh bằng Ctrl/Cmd+K, bảng phím tắt, chế độ tập trung, vùng chia kéo được và chỉnh được bằng phím. Phục hồi vị trí cuộn, focus và kích thước khi Back. Đăng ký dần các đích đã dùng được.
- **Thử** Chuyển theme trước và sau tải lại, mở liên kết sâu, dùng riêng Tab/Enter/Escape. Kiểm tra nhãn tiếng Việt dài, IPA, thu phóng 200%, màn 360 px, laptop và màn rộng. Lệnh nhanh không chiếm phím khi gõ hoặc dùng bộ gõ.

<a id="web-03"></a>
#### WEB-03 · Tài khoản và lần học đầu

- **Đọc** [Identity](../requirements/identity-learner.md), [Keycloak](../../infra/keycloak/README.md), [auth Web hiện có](../../apps/admin-web/src/app/auth), [phiên Mobile](../../apps/mobile/src/auth), `account/learner-gate.tsx`, `onboarding/`, `MeController` và `LearnerController`.
- **Làm** Dùng client OIDC công khai riêng cho learner với Authorization Code + PKCE, đăng ký, đăng nhập, callback, đăng xuất và xử lý gia hạn. Xác minh cấu hình realm, vai trò, audience, redirect, logout, CORS và cơ chế đăng ký. Giữ luồng confidential của Mobile ở đúng nơi. Không nhúng secret vào bundle.
- **Cải tiến** Sau xác thực quay lại đích nội bộ hợp lệ, giữ lựa chọn khi quay lại trong ba bước mục tiêu, trình độ và thời lượng. Xử lý tải hồ sơ chậm, lưu lỗi và phiên đã hoàn tất ở tab khác. Chỉ chuyển tiếp khi Core xác nhận.
- **Thử** Tài khoản mới và cũ, sai vai trò, bị khóa, callback lỗi, đích chuyển hướng ngoài hệ thống, reload khi xác thực, thoát rồi đăng nhập tài khoản khác. Kiểm tra cùng danh tính learner có cùng hồ sơ với Mobile.

<a id="web-04"></a>
#### WEB-04 · Dữ liệu đáng tin cậy khi mạng không ổn định

- **Đọc** [API Mobile](../../apps/mobile/src/api) gồm `client.ts`, `revision-queue.ts`, `rate-limit.ts`, `full-purge.ts` và test tương ứng. Xem `preferences/`, `entitlement/`, `LearnerEntitlementController` và [yêu cầu phi chức năng](../requirements/non-functional.md).
- **Làm** Dùng chung client của WEB-03, lỗi theo HTTP contract, mã đối chiếu, phân trang, upload, binary, SSE có xác thực, hủy request và retry theo loại thao tác. Phân vùng cache theo tài khoản. Tuần tự hóa ghi theo phiên, giữ revision và khóa cho cùng ý định, phân biệt xung đột với trùng request. Dọn cache và hủy ghi muộn khi đổi người.
- **Cải tiến** Hiện trạng thái đang lưu/đã lưu/chưa đồng bộ, nút phục hồi, lý do khóa và quota theo tính năng. Tách cài đặt tạm thời với mặc định tài khoản. Chỉ lưu cục bộ dữ liệu được phép.
- **Thử** Sửa tùy chọn thật. Mô phỏng mất mạng sau khi Core ghi, gửi hai thay đổi liên tiếp, 401 đồng thời, 403, 409, 429 và logout giữa request. Dữ liệu của A không xuất hiện ở B kể cả khi Back.

<a id="web-05"></a>
#### WEB-05 · Trình phát và ghi âm

- **Đọc** [Media Mobile](../../apps/mobile/src/media), `lessons/lesson-media-player.tsx`, `lessons/use-lesson-sentence-transport.ts`, `LearnerShadowingController`, `AssessmentAudio` và [quyền microphone trên Web](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).
- **Làm** Tách phát audio được bảo vệ và player YouTube chính thức. Xử lý mốc tuyệt đối/đầu đoạn, tua, loop A–B, tốc độ khả dụng, chuyển nguồn, Range, hết quyền và lỗi nhúng. Dùng chung cơ chế nhường audio khi phát mẫu, phát từ và thu. Giải phóng track, URL tạm, timer, listener khi rời màn.
- **Cải tiến** Kiểm tra mic, chọn đầu vào khi có nhiều thiết bị, báo mức tín hiệu, thử định dạng trình duyệt thực sự ghi được và Core giải mã được. Có điều khiển bàn phím, phát thủ công khi autoplay bị chặn và phương án khi không có mic. Giữ âm thanh riêng tư ngoài cache công khai.
- **Thử** Audio và clip có offset khác 0, thay đổi tốc độ, chuyển tab, rút thiết bị, từ chối/thu hồi quyền và tải lại. Phát, thu thật và thử đường giải mã trên dữ liệu có phép. Kiểm tra ngừng phát khi thu. Kiểm tra chính sách player trước khi triển khai lớp phụ đề.

### Đợt 2 · Từ điển và bài học

<a id="web-06"></a>
#### WEB-06 · Từ điển ngay tại chỗ

- **Đọc** [Lexicon và Vocabulary](../requirements/lexicon-vocabulary.md), `lexicon/`, `vocabulary/save-word-button.tsx`, `use-saved-vocabulary-status.ts`, `LexiconController`, `LexiconAudioController` và `VocabularyController`.
- **Làm** Giữ thứ tự tìm của Core, dạng khớp, biến thể, cụm từ, từ nguyên, nghĩa, ví dụ, IPA, ghi âm theo vùng và nguồn/license. Tách EN–VI với EN–EN. Lưu chính xác nghĩa và ngữ cảnh, kiểm tra trạng thái lưu theo lô. Tôn trọng OQ-009 khi thiếu recording.
- **Cải tiến** Tra bằng bôi đen hoặc bàn phím, ghim bảng bên cạnh, so sánh hai nghĩa, lịch sử tra có xóa và URL mở đúng mục. Trả focus về vị trí đang học. Chỉ bật trong phần đã được phép xem.
- **Thử** Tìm dạng biến đổi, gõ nhanh rồi xóa, mở từ chỉ có EN, phát biến thể thiếu file, lưu hai nghĩa khác nhau, bấm lặp, chạm quota và mở lại. Không tự thay giọng nguồn khác.

<a id="web-07"></a>
#### WEB-07 · Chọn đúng bài và quay lại đúng chỗ

- **Đọc** [Lesson](../requirements/lesson.md), `lessons/lesson-library-screen.tsx`, `lesson-overview-screen.tsx`, `learn-tab-intent.ts`, `__tests__/lesson-library-and-switcher.test.tsx` và `LearnerLessonController`.
- **Làm** Danh mục, tìm kiếm, lọc theo kênh/chủ đề/CEFR/nguồn/hoạt động, phân trang, tình trạng học, chi tiết, chọn hoạt động nhanh, lưu và bỏ lưu, báo lỗi câu hiện có. Hiển thị đúng quyền khi nội dung bị ẩn hoặc đổi gói.
- **Cải tiến** Chuyển danh sách/lưới, bộ lọc trên URL, lưu bộ lọc ưa thích, xem trước thông tin và lịch sử mà không rời kết quả. Trả lại đúng trang, cuộn và lựa chọn. Nối từng hoạt động thật ở WEB-09–11.
- **Thử** Dữ liệu nhiều trang, hai bộ lọc liên tiếp trả về ngược thứ tự, hết kết quả, link sai và quyền bị thu hồi sau khi tải. Kiểm tra kệ cá nhân sau reload và đường vào từ liên kết sâu.

<a id="web-08"></a>
#### WEB-08 · Từ liên kết YouTube tới bài riêng

- **Đọc** [Luồng tạo bài](../features/lesson-build.md#personal-youtube-preparation), [quy định bài riêng](../requirements/lesson.md#fr-lsn-012--personal-youtube-lessons), `lessons/personal-api.ts`, `personal-create-screen.tsx`, `use-personal-lesson-progress.ts`, `__tests__/personal-youtube-flow.test.tsx` và `CommunityLessonController`.
- **Làm** Tìm theo link, hiện đoạn công khai và riêng có quyền, kiểm tra nguồn, chọn khoảng, gửi, xem tiến độ từng bước qua SSE và tải lại trạng thái khi đứt kết nối. Theo dõi từ kệ sau khi đóng tab. Cho hủy, xử lý thất bại, chuyển sang chọn chế độ khi sẵn sàng. Phân biệt gỡ lưu, xóa bài riêng và hủy tạo.
- **Cải tiến** Thanh chọn đoạn có tay kéo và nhập thời gian chính xác, nghe thử hai đầu, so sánh với đoạn đã có, tổ chức playlist, thư mục và tag. Hiện hạn mức thực và mốc đặt lại. Không tự suy đoán đoạn trùng hay tính phí.
- **Thử** Khoảng biên, hai tab gửi trùng, nguồn không phù hợp, hủy khi đang chạy, reload giữa chừng, mất SSE, quay lại sau khi hoàn tất. Kiểm tra yêu cầu riêng tư, bản công bố độc lập, quota trước/sau và quyền người khác.

<a id="web-09"></a>
#### WEB-09 · Lesson Studio

- **Đọc** `lessons/lesson-activity-screen.tsx`, `watch/watch-practice.tsx`, `use-karaoke-cursor.ts`, `lesson-mode-settings-store.ts`, `study-display-sheet.tsx`, test `lesson-experience` và các API Lesson.
- **Làm** Phát đúng đoạn, đồng bộ câu/từ, nhóm ý, tua theo từ hoặc tra nghĩa, dịch, IPA, ghi chú từ vựng/ngữ pháp, hiển thị phụ đề và tự chuyển câu theo tùy chọn. Giữ player khi đổi hoạt động trong bài. Tách cài đặt theo mode, đặt lại và lưu mặc định theo hợp đồng.
- **Cải tiến** Chia vùng video/transcript/tra từ co giãn, tìm trong phụ đề, ghim câu theo thời gian, nghe ẩn chữ, lặp từng câu có khoảng nghỉ để nói, luyện tốc độ tăng dần trong giới hạn player. Hỗ trợ chạy hoàn toàn bằng phím và chế độ hẹp một vùng. Không che điều khiển YouTube.
- **Thử** Audio gốc, YouTube bắt đầu giữa video, thiếu mốc từ, câu cách nhau bởi khoảng lặng, từ thuộc cụm, tua lùi, đổi chế độ mạng chậm. Thử Watch lại từ lộ trình khi WEB-18 nối vào. Kiểm tra không tạo thưởng trùng.

<a id="web-10"></a>
#### WEB-10 · Nghe chép chính tả

- **Đọc** [Dictation](../requirements/lesson.md#dictation), `lessons/dictation/`, `lessons/api.ts`, `dictation-logic.test.ts` và nhánh Core xử lý `check-progress` cùng nộp lượt.
- **Làm** Giữ ba mức gợi ý, gợi ý tên riêng, Word Pool, tự phát lại, kiểm tra khi nhập, gợi ý tiếp theo, hiện đáp án khi được phép, so sánh token và thời điểm mở từng lớp ngữ cảnh. Phân biệt đã thử, khớp chính xác và hoàn thành theo Core. Không tự đặt ngưỡng trong OQ-002.
- **Cải tiến** Dùng phím để nghe lại, điền, nộp, chuyển câu, chèn từ tại con trỏ hoặc kéo thả. Hỗ trợ từ lặp, thay vùng chọn, bộ gõ tiếng Việt, tùy chọn che từ và danh sách luyện lại câu khó. Giữ focus sau phản hồi và tránh gợi ý chính tả từ trình duyệt.
- **Thử** Sai/thiếu/thừa từ, viết tắt, dán nội dung, gõ khi mạng chậm, rời câu trước khi phản hồi, gửi lại sau mất mạng, tải lại và giới hạn `sentenceIds`. So lịch sử và số hoàn thành với Core. Đổi sang Watch không làm rò đáp án trong màn làm bài.

<a id="web-11"></a>
#### WEB-11 · Shadowing và nghe lại có kiểm soát

- **Đọc** [Shadowing](../requirements/lesson.md#shadowing), `lessons/shadowing/`, `__tests__/lesson-shadowing.test.tsx`, `LearnerPronunciationAttempts`, `LearnerShadowingIT` và MOB-30.
- **Làm** Lấy ràng buộc theo revision, chạm hoặc giữ để thu, dừng audio mẫu trước mic, nghe nháp, thu lại, gửi đúng multipart, giữ khóa retry. Theo dõi, hủy và khôi phục lượt đang chờ. Hiện chi tiết điểm, từ/âm vị yếu, IPA, nghe lát từ, so sánh A/B và lịch sử theo dữ liệu thật.
- **Cải tiến** So sánh các lần thu còn hạn cạnh nhau, phát luân phiên mẫu và người học, đánh dấu vùng cần tập, đồ thị biên độ cho nguồn được phép, chế độ lặp nghe–thu–xem kết quả có nút dừng. Không gán chẩn đoán mà dịch vụ chưa cung cấp.
- **Thử** Từ chối mic, im lặng, file lớn, revision cũ, hết quota, retry sau nhận yêu cầu, cancel, reload khi chờ. Mở audio sát `expiresAt` rồi thử phát qua hạn và qua URL cũ, đổi tài khoản. Chặn phát và dọn bản sao, giữ phần lịch sử Core còn cho xem.

### Đợt 3 · Từ vựng, ngữ pháp và luyện thi

<a id="web-12"></a>
#### WEB-12 · Bộ từ và thẻ ghi nhớ

- **Đọc** `vocabulary/study-api.ts`, `study-presentation.ts`, `flashcard-review-coordinator.ts`, `flashcard-pending-store.ts`, `use-flashcard-warmup.ts`, test màn học và `VocabularyStudyController`.
- **Làm** Duyệt pack → unit → mục từ, đúng thứ tự, tiến độ và mode khả dụng. Xem các nghĩa, ví dụ, ảnh và audio. Học theo unit hoặc pack với chế độ đến hạn kèm từ mới hay toàn bộ, lật thẻ, chọn mức nhớ, xem lịch dự kiến và đánh dấu đã thuộc. Tách SRS bộ chuẩn khỏi thẻ cá nhân.
- **Cải tiến** Học bằng Space và phím số, nút tương đương cho cảm ứng, xem số thẻ còn lại, chọn kích thước phiên và lịch ôn sắp tới từ dữ liệu thật. Tự phát recording đúng giọng khi lật nếu được phép, tránh phát lại vì refetch.
- **Thử** Thẻ thiếu media, hai tab đánh giá cùng thẻ, khôi phục lần gửi chưa rõ kết quả, ôn sớm, đổi gói giữa lúc cache còn dữ liệu. Kiểm tra số lượt review và ngày ôn sau reload. Không tải chi tiết từng hàng khi có dữ liệu theo nhóm.

<a id="web-13"></a>
#### WEB-13 · Luyện từ và Guess Word

- **Đọc** [Khôi phục Guess Word](../architecture/http-api-contract.md#guess-word-session-recovery-mob-12), `vocabulary/use-guess-session.ts`, `practice-session-coordinator.ts`, `study-practice-api.ts`, `__tests__/guess-screens.test.tsx` và `practice-screens.test.tsx`.
- **Làm** Đủ `CHOOSE_MEANING`, `CHOOSE_WORD`, `LETTER_SCRAMBLE`, `MISSING_LETTERS`, `LISTEN_WRITE`, `CONTEXT_CLOZE`, `GUESS_WORD`, `MIXED` theo phạm vi được phép. Đổi mode trong phiên nếu hỗ trợ. Giữ masking, gợi ý, kiểm tra từng câu, thử lại và bỏ cuộc theo phiên bản. Lưu nháp, tiếp tục, xác nhận nộp khi còn câu trống và xem lịch sử.
- **Cải tiến** Chọn bằng phím, kéo và sắp lại chữ, nhập ô bất kỳ, dán nguyên từ, nghe lại, lưu từ sai, phân tích đúng lần đầu/có gợi ý/thử lại và luyện lại nhóm câu khó. Giữ đúng nghĩa trong phản hồi và khi lưu.
- **Thử** Mỗi mode có ca làm và nộp. Kiểm tra v1/v2, không lộ đáp án trong HTML, tên tài nguyên hay text hỗ trợ. Retry hint/check, chuyển mode, hết hạn khi để yên, mở lại đúng pack/unit và `entryIds`. Không đổi lịch SRS. Tra OQ-010 trước khi thay đổi quyền phiên đang mở.

<a id="web-14"></a>
#### WEB-14 · Từ đã lưu và hàng đợi đến hạn

- **Đọc** `vocabulary/collections-api.ts`, `collection-memberships.ts`, `due-review-coordinator.ts`, `use-save-vocabulary.ts`, `use-saved-card-audio.ts`, `VocabularyCollectionController` và OQ-008.
- **Làm** Tạo, sửa, xóa và chọn bộ, bìa, gắn/gỡ và di chuyển thẻ, tìm kiếm, lọc, ôn đến hạn, hiển thị lịch và trạng thái. Nối bộ chọn vào mọi lối lưu hiện có. Giữ nguồn câu, nghĩa được chọn, quyền media và hành vi bộ mặc định theo Core.
- **Cải tiến** Bảng/thẻ, chọn hàng loạt, báo kết quả từng mục, mở về ngữ cảnh gốc. Nhập/xuất CSV dữ liệu cá nhân đủ quyền, có xem trước, ánh xạ, phát hiện trùng, giới hạn dung lượng và xử lý an toàn ô có thể chạy công thức. Không xuất học liệu được bảo vệ.
- **Thử** Cùng chữ khác nghĩa, hai bộ cùng thẻ, xóa bộ, vượt quota giữa lô, nhập lại file, lỗi một hàng, ôn qua hai tab, mất quyền media và đăng nhập lại. Số từ đã lưu và đến hạn phải khớp ở mọi màn.

<a id="web-15"></a>
#### WEB-15 · Ngữ pháp và phiên đánh giá dùng chung

- **Đọc** [Grammar và phiên ghim phiên bản](../requirements/grammar-toeic.md), `grammar/`, `assessment/use-assessment-session.ts`, `assessment-draft-store.ts`, `GrammarCatalogController` và `AssessmentSessionController`.
- **Làm** Duyệt chủ đề, chủ đề con, độ khó Part 5 và ngân hàng, khóa kế thừa, chọn phạm vi và số câu. Phân biệt Study có giải thích tức thời với Practice. Xây phần dùng chung cho lưu đáp án, cờ, tiếp tục, bỏ phiên, nộp và lịch sử riêng từng domain. Giữ phiên bản câu hỏi ban đầu.
- **Cải tiến** Cây chủ đề cạnh bài luyện, lọc theo điểm yếu, điều hướng bằng phím, xem song song câu và giải thích, đầy đủ dịch câu, dịch lựa chọn, ghi chú từ, lưu cấu trúc và luyện lại theo nhóm.
- **Thử** Chủ đề không có câu, quay lại cùng route, hai lần bấm bắt đầu, check khi autosave đang chạy, xung đột revision, nộp lúc còn thay đổi cuối, ẩn nguồn sau khi mở phiên. Xác minh không lộ đáp án trước hạn và chỉ có một kết quả.

<a id="web-16"></a>
#### WEB-16 · Phòng thi TOEIC

- **Đọc** [TOEIC](../requirements/grammar-toeic.md#toeic), D-042, `toeic/toeic-session-screen.tsx`, `toeic-wall-clock.ts`, `toeic-audio-queue.ts`, `toeic-html-parser.ts`, test `toeic-session-parts15`, `toeic-session-parts67-timer`, `ToeicCatalogController` và module Assessment.
- **Làm** Lọc năm/bộ đề/quyền, thống kê, đề đang làm, chọn phần và phạm vi, Drill, Study, Full Test. Giữ phần hướng dẫn với mẫu, thứ tự audio và hình, ba lựa chọn Part 2, nhóm câu, vị trí trống Part 6 và nhiều văn bản Part 7. Dùng đồng hồ tổng theo mốc thời gian và thời lượng ghim, phân biệt hạn nháp. Nộp lần cuối đúng một lần khi hết giờ còn hiệu lực.
- **Cải tiến** Bảng câu 1–200 luôn truy cập được, cờ, gạch lựa chọn, highlight, chỉnh cỡ chữ, chia và đổi kích thước văn bản/câu hỏi, chuyển tài liệu bằng phím, giữ vị trí cuộn từng vùng. Trình phát liên tục qua các phần, điều khiển theo mode. Hiện trạng thái đã lưu, cảnh báo trước khi rời.
- **Thử** Làm đủ bảy Part trên dữ liệu hợp lệ, nhảy từ câu 200 về 1, sửa rồi nộp, nghe tiếp đúng clip sau reload, tab nền, máy ngủ, mất mạng sát giờ, nhấn nộp trùng. Kiểm tra bảng phức tạp và HTML an toàn, không lộ transcript hay đáp án trong phiên bị che. Kết quả cơ bản phải xem được ngay ở gói này.

<a id="web-17"></a>
#### WEB-17 · Chữa đề và phân tích TOEIC

- **Đọc** [Quy đổi điểm](../requirements/grammar-toeic.md#br-toe-001--server-scoring), `toeic/toeic-review-progress-store.ts`, `toeic-highlight.ts`, `toeic-passage-html.ts`, `toeic-history-screen.tsx` và projection kết quả Assessment.
- **Làm** Lịch sử, số câu đúng theo phần, nhãn ước tính và điểm quy đổi chỉ khi server trả. Giữ chữa từng câu, nhóm đoạn, nhảy từ chỗ trống, lọc sai/trống/cắm cờ, transcript song ngữ từng dòng, nghe lặp, chép, lật từ, ghi chú, lưu từ và vị trí đã chữa.
- **Cải tiến** So sánh hai lượt cùng phạm vi, phân tích từng Part và thời gian mỗi câu nếu đo được, chọn nhóm để luyện lại từ nguồn còn quyền. Đồng bộ highlight văn bản với câu hỏi và âm thanh khi có mốc tin cậy.
- **Thử** Full Test, Drill đủ một kỹ năng, Drill ngắn, Study, phiên thiếu thống kê, bản cũ sau tái xuất bản. Kiểm tra Part 1–2 lấy nội dung từ kết quả đã mở, Part 6–7 điều hướng vượt bộ lọc, luyện lại không ghi đè lần thi.

### Đợt 4 · Hành trình cá nhân

<a id="web-18"></a>
#### WEB-18 · Học liên tục theo lộ trình

- **Đọc** [Lộ trình](../requirements/curriculum-gamification.md), `curriculum/curriculum-launcher.ts`, `curriculum-study.tsx`, `curriculum-timeline.tsx`, `curriculum-launcher.test.ts`, `CurriculumController` và consumer nhận kết quả.
- **Làm** Duyệt, ghi danh, chặng bắt buộc/tùy chọn, quyền và trạng thái. Nối `LESSON`, `VOCABULARY_REVIEW`, `GRAMMAR_PRACTICE`, `TOEIC_DRILL`, `TOEIC_TEST`. Bảo toàn item, loại hoạt động, câu, từ, chủ đề con, Part và số câu theo config. Tải lại quyền và trạng thái từ Core trước khi mở và sau khi hoàn tất.
- **Cải tiến** Bản đồ chặng cạnh màn học có thể thu gọn, lý do khóa, xem trước bước tới, trở về đúng chặng và mở bước kế mà không dò lại danh mục. Nêu rõ khi đang chờ xác nhận, đã hoàn thành hay chỉ luyện thêm.
- **Thử** Chạy từng loại xuyên suốt đến mở khóa tiếp theo. Cùng một bài ở hai mục với lát cắt khác nhau, replay Watch, nhánh tùy chọn sau khi xong, deep link cũ, hết quyền và sự kiện đến muộn. Không tự mở khóa hay thưởng hai lần.

<a id="web-19"></a>
#### WEB-19 · Tài khoản, cài đặt và hộp thư

- **Đọc** [Hồ sơ và tùy chọn](../requirements/identity-learner.md), [thông báo](../requirements/analytics-notification-chat.md), `account/`, `preferences/`, `entitlement/`, `notifications/`, [avatar](../../packages/learner-avatars), `LearnerNotificationController` và MOB-28–29.
- **Làm** Hồ sơ, mục tiêu TOEIC, avatar có sẵn hoặc ảnh riêng, chọn/chụp và xử lý hướng ảnh, ngôn ngữ, theme, giọng, tốc độ, xóa cache, đặt lại tùy chọn, Free/Plus và hạn mức. Hộp thư phân trang, lọc chưa đọc, đánh dấu từng tin/tất cả, đồng bộ số chưa đọc.
- **Cải tiến** Cắt ảnh có xem trước, phân biệt cài đặt trên máy và toàn tài khoản, hoàn tác khi lưu lỗi. Mở đúng đích thông báo bằng loại và mã đã kiểm quyền, xử lý đích hết hạn. Cho chọn nhắc học, chỉ bật thông báo trình duyệt khi có sự đồng ý và hạ tầng hỗ trợ.
- **Thử** Tệp lỗi, ảnh xoay, đổi avatar rồi refresh, đổi gói, xóa cache không mất bản nháp, đổi accent giữa bài, mở tin hai lần, thay nhóm người nhận, từ chối thông báo và chuyển tài khoản. Nhận tin không tự đánh dấu đã đọc.

<a id="web-20"></a>
#### WEB-20 · Tiến độ và sổ lỗi sai

- **Đọc** `progress/learner-progress.tsx`, `weakness-action-router.ts`, `study-time/`, `AnalyticsController`, [nguồn sự kiện](../requirements/analytics-notification-chat.md), MOB-32 và từng module sở hữu lượt làm.
- **Làm** Theo dõi thời gian học thực ngay trong các màn đã xây. Tổng quan ngày/tuần, bảy nhóm kỹ năng, điểm yếu kèm cỡ mẫu, lịch sử và đường luyện bù. Phân biệt thiếu dữ liệu với điểm 0, tổng cũ với dữ liệu theo Part. Đọc chi tiết lỗi từ chủ sở hữu hợp lệ, không chuyển bản thu riêng sang Analytics.
- **Cải tiến** Lịch nhiệt, lọc thời gian và kỹ năng, nhóm câu chép sai, phát âm cần tập, từ khó, chủ đề ngữ pháp và Part TOEIC. Mở ngữ cảnh, tạo phiên luyện lại, theo dõi cải thiện. Chỉ đưa nhận xét có bằng chứng và chỉ số có căn cứ.
- **Thử** Người mới, thiếu mẫu, đổi ngày, mất kết nối, gửi lặp, chuyển tab, hai thiết bị chồng thời gian, bản ghi đã hết hạn. Đối chiếu tổng theo cùng múi giờ giữa Web, Mobile, Admin và dữ liệu Core. Chạy đường luyện bù tới kết quả mới.

<a id="web-21"></a>
#### WEB-21 · Hôm nay học gì

- **Đọc** `home/home-screen.tsx`, `home-model.ts`, `home-today.tsx`, `home-highlights.tsx`, `home-studio.tsx`, `ContinueLearningView`, các truy vấn tiến độ, từ đến hạn và nhiệm vụ.
- **Làm** Cho người mới bắt đầu từ onboarding và người cũ tiếp tục theo đúng ngữ cảnh. Đưa bài dở, từ cần ôn, nhiệm vụ, mục tiêu, tiến độ, từ trong ngày, điểm yếu và bài riêng đang tạo vào một trang có hành động chính rõ ràng. Lấy tóm tắt thưởng thật, nối chi tiết ở WEB-23.
- **Cải tiến** Chọn quỹ thời gian 5/15/30/60 phút cho phiên hôm nay, kế hoạch tuần kéo đổi thứ tự và chỉnh bằng phím, đề xuất theo mục tiêu, lịch ôn và kết quả, kế hoạch TOEIC có thể điều chỉnh. Giải thích lý do chọn bài, cho đổi hoặc hoãn. Giữ riêng mục tiêu onboarding. Không hứa mức tăng điểm.
- **Thử** Rỗng, nhiều phiên dở, không có đường học, mục bị khóa, một nguồn tải lỗi, qua ngày và hoàn thành bài từ tab khác. Kiểm tra mỗi lối tắt đi đúng đích và trang chủ cập nhật mà không cần đăng nhập lại.

<a id="web-22"></a>
#### WEB-22 · Ghi chú, đọc hiểu và luyện viết

- **Đọc** `lessons/lesson-context-section.tsx`, `vocabulary/vocabulary-note.ts`, `toeic/toeic-highlight.ts`, quyền của nguồn và các API lưu nghĩa. Phân biệt ghi chú biên tập, bài làm, thẻ SRS với tài liệu riêng người học. Xác lập owner cho hành vi mới cùng thay đổi.
- **Làm** Sổ tay có thư mục, tag, tìm kiếm, định dạng, đánh dấu, liên kết đến câu/mốc phát, nghĩa từ, cấu trúc và câu đã được phép chữa. Lưu tự động, xử lý xung đột và quay lại nguồn. Chuyển nội dung hợp lệ thành thẻ qua Vocabulary.
- **Cải tiến** Đọc văn bản cá nhân hoặc học liệu có quyền, tô từ đã biết, tra/lưu tại chỗ, đối chiếu bản dịch sẵn có, theo dõi tốc độ đọc và tự kiểm tra hiểu bài. Luyện viết nhật ký, email, dịch câu và kể lại đoạn đã xem với từ mục tiêu, lưu phiên bản và so sánh sửa đổi. Tận dụng bài mẫu đã duyệt. Phản hồi AI có cấu trúc chỉ khi có hợp đồng và hạn mức được duyệt.
- **Thử** Tạo từ Lesson, Grammar, TOEIC sau nộp và Lexicon. Tìm lại sau reload, mở đúng nguồn, khôi phục bản viết, thử hai tab cùng sửa, nguồn mất quyền, nội dung dán có markup và tài khoản khác. Không lưu bản sao trái quyền hoặc suy diễn điểm chính thức.

### Đợt 5 · Động lực học và cửa hàng

<a id="web-23"></a>
#### WEB-23 · Thành tích có thể đối chiếu

- **Đọc** [Gamification](../requirements/curriculum-gamification.md), `progress/gamification-api.ts`, `mission-actions.ts`, `rewards.tsx`, `GamificationQueryService`, `RewardPolicy`, `StreakService` và [Admin Rewards](../../apps/admin-web/src/pages/rewards).
- **Làm** Hiển thị cấp, tiến độ lên cấp, chuỗi hiện tại/kỷ lục, nhiệm vụ theo chu kỳ, nhận thưởng thủ công, thành tựu, huy hiệu, số dư và sổ Kim cương. Giữ đồng bộ với trang chủ, thông báo và lịch sử sau mỗi hành động. XP dùng tính cấp.
- **Cải tiến** Giải thích điều kiện còn thiếu, mở đúng bài từ nhiệm vụ, lọc lịch sử theo nguồn và khoảng ngày, xem chi tiết biến động và chia sẻ thẻ thành tích có xem trước, loại dữ liệu riêng tư.
- **Thử** Qua ngày UTC, qua tuần, claim đồng thời, sự kiện phát lại, mốc cấp và điều chỉnh từ Admin. Đối chiếu sổ với số dư, phiên làm lại không phát thưởng sai. Kiểm tra cách hiển thị loại giao dịch mới trên Mobile.

<a id="web-24"></a>
#### WEB-24 · Shop, giao dịch và kho vật phẩm

- **Đọc** `DiamondTransaction`, `GamificationAdminService.adjustDiamonds`, sổ giao dịch, lưu ví và migration trong [Core](../../apps/core-service/src/main/resources/db/migration). Kiểm tra contract với Entitlement và Admin. Các kiểu giao dịch sẵn có chưa chứng minh đã có nghiệp vụ mua.
- **Làm** Hoàn thiện từ quản trị danh mục, giá bằng Kim cương, trạng thái bán và thời điểm hiệu lực tới cửa hàng, tìm/lọc, yêu thích, so sánh, xem trước, xác nhận giá/số dư sau mua, mua, trang bị, tháo, kho và biên nhận. Có vật phẩm dùng được ngay để kiểm chứng. Tách vật phẩm sở hữu lâu dài, vật phẩm có hạn và số lượng tiêu hao.
- **Core và Admin** Xác định owner trong kiến trúc hiện hữu. Máy chủ xác minh giá, hạn, quyền, tồn và số dư. Trừ ví, ghi sổ và cấp vật phẩm nguyên tử, chống mua trùng và chi quá số dư. Có lịch sử điều chỉnh và đối soát, không sửa giao dịch gốc. Admin quản lý danh mục, tìm giao dịch và xem thống kê nhận/tiêu/tồn. Kiểm tra tác động đến client cũ.
- **Cải tiến** Hiện còn thiếu bao nhiêu và nhiệm vụ phù hợp. Đồng bộ sở hữu theo tài khoản, phân biệt vật phẩm chỉ hiển thị trên Web. Giá và mức thưởng minh họa trong trao đổi trước chưa phải chính sách thật.
- **Thử** Integration test trên PostgreSQL với hai tab mua cùng món, hai món vượt tổng số dư, retry sau timeout, đã sở hữu, giá đổi khi đang xem, hết hạn bán, lỗi giữa ghi sổ và cấp vật phẩm. Kiểm tra rollback, tồn kho, số dư và biên nhận bằng lần đọc mới.

<a id="web-25"></a>
#### WEB-25 · Cá nhân hóa và bộ sưu tập theo mùa

- **Đọc** Token WEB-02, avatar WEB-19, quản lý asset và quyền sở hữu WEB-24. Kiểm tra license và nguồn trước khi đưa tài nguyên vào repo.
- **Làm** Theme toàn ứng dụng, avatar, khung tĩnh/động, banner, danh hiệu trang trí, sticker, âm thanh hoàn thành và thẻ chia sẻ. Có nhiều phong cách hoàn chỉnh, ví dụ Matcha, Midnight, Sakura. Giữ sáng/tối mặc định và tùy chọn tiếp cận miễn phí. Danh hiệu thành tích chỉ theo điều kiện học tập.
- **Cải tiến** Xem thử trực tiếp trên Home, player, thẻ từ và bài thi. So trước/sau, hủy để trở về đúng lựa chọn, lưu phối hợp yêu thích, trang bị từ kho. Admin lên lịch bộ theo mùa như Tết, Trung thu, Giáng sinh, quản lý xem trước và ngày bán.
- **Thử** Hết mùa vẫn tôn trọng quyền sở hữu đã cấp, asset mất có fallback, đổi tài khoản không chớp theme cũ, tắt âm/chuyển động, tương phản văn bản và trạng thái đúng/sai. Kiểm tra giao diện mới ở màn hẹp, đang làm bài và sau đăng nhập lại.

<a id="web-26"></a>
#### WEB-26 · Vật phẩm tiêu hao

- **Đọc** `StreakService`, `MissionProgressService`, quy tắc ngày và chu kỳ, giao dịch WEB-24, quyền lợi và nhiệm vụ Admin. Đối chiếu tác động trên Mobile và Analytics.
- **Làm** Luồng xem công dụng, mua, số lượng, dùng, xác nhận, lịch sử, hết hạn và khôi phục khi mất mạng. Triển khai lượt thử theme có hạn. Với Streak Freeze và đổi nhiệm vụ, xác lập điều kiện áp dụng, giới hạn, thời điểm tiêu, xử lý khi đã có tiến độ và khả năng lạm dụng trước khi bật.
- **Cải tiến** Xem trước ngày được bảo vệ, nhãn tách ngày học thật với ngày được giữ chuỗi, giải thích khi không dùng được. Cho Admin cấu hình, tạm ngừng bán và xem lịch sử sử dụng. Hồi chuỗi, thêm nhiệm vụ, dung lượng hoặc lượt dùng AI/YouTube chỉ kích hoạt sau quyết định riêng về chi phí, quota và Plus.
- **Thử** Hai thiết bị dùng vật phẩm cuối, cùng yêu cầu gửi lại, giáp ngày UTC, ngày đã học, đổi sau nhận thưởng, hết hạn khi tab ngủ. Không phát XP, làm giả thời gian, sửa điểm hay nhân đôi phần thưởng. Phần cần quyết định còn thiếu phải ghi rõ và giữ mở nếu thuộc gói bắt buộc.

<a id="web-27"></a>
#### WEB-27 · Không gian học cá nhân

- **Đọc** `study-time/`, quy tắc ghi thời gian WEB-20, vật phẩm và trang bị WEB-24–25. Phối hợp với trình phát WEB-05 để tránh đè âm thanh bài học.
- **Làm** Phòng học minh họa 2D có vị trí trang trí, bàn, cây, đèn, nền và phụ kiện. Có phòng và bạn đồng hành cơ bản miễn phí. Trang bị đồ đã mua, xem thử, di chuyển, hoàn tác, lưu và mở lại. Bạn đồng hành có trang phục và trạng thái khi tập trung/nghỉ/hoàn thành, có thể ẩn.
- **Cải tiến** Pomodoro 25/5, 50/10, tùy chỉnh, tạm dừng/tiếp tục, danh sách việc nối kế hoạch, âm thanh môi trường tùy chọn và tổng kết. Đồng hồ chạy qua thay đổi tab, chỉnh bố cục được bằng phím hoặc chạm. Không phạt người nghỉ học.
- **Thử** Khôi phục bố cục, đổi thiết bị, tài nguyên lỗi, giảm chuyển động, chuyển sang nghe và thu, hai tab hẹn giờ, đóng máy rồi mở lại. Thời gian mở phòng hoặc nghỉ không tự được quy thành thời gian học.

### Đợt 6 · Phản hồi và ủng hộ

<a id="web-28"></a>
#### WEB-28 · Từ báo lỗi tới thông báo đã xử lý

- **Đọc** `lessons/lesson-overview-screen.tsx`, `CommunityLessonController.report`, luồng duyệt bài cộng đồng, [Admin Lessons](../../apps/admin-web/src/pages/lessons), [thông báo](../../apps/admin-web/src/pages/notifications) và quyền riêng tư từng nguồn.
- **Làm** Nút báo lỗi ngay ở câu, bản dịch, timestamp, từ, audio, lượt chấm, câu Grammar/TOEIC, lộ trình, giao dịch và lỗi hệ thống. Gắn loại, ID, phiên bản, mô tả và thông tin kỹ thuật tối thiểu. Giữ tương thích báo cáo câu từ Mobile. Cho xem trước và xóa ảnh tự chọn, kiểm tra file và phân quyền. Không tự thu âm, chụp màn hình hay gửi token.
- **Đánh giá và góp ý** Cuối bài cho đánh giá 1–5 sao và mức khó riêng, lý do, nhận xét, sửa đánh giá của mình. Hỗ trợ bài học, bộ từ, đề, chủ đề và lộ trình. Tách đề xuất tính năng khỏi báo lỗi. Cho xem lịch sử, bổ sung thông tin và nhận thông báo kết quả, không cần Chat.
- **Admin** Lọc, phân công, gộp trùng, xác minh, yêu cầu bổ sung, đóng, ghi lý do và phản hồi. Có thống kê chất lượng kèm cỡ mẫu, giới hạn tần suất, phân quyền và audit. Không tự thưởng Kim cương cho báo cáo.
- **Thử** Gửi từ người A → Admin xử lý → A nhận tin và mở đúng phiếu. Thử B truy cập phiếu hoặc tệp A, gửi trùng, nguồn đã cập nhật, sửa sao, spam, đính kèm lỗi và phản hồi chứa markup. Không lộ đáp án hay dữ liệu người khác.

<a id="web-29"></a>
#### WEB-29 · Trợ giúp, Donate và cập nhật

- **Đọc** [Phạm vi sản phẩm](../product/prd.md#8-release-direction-va-non-goals), [cấu hình](../CONFIGURATION.md), trang Settings và quản trị nội dung hiện hữu. Xác định nơi quản lý nội dung công khai được duyệt.
- **Làm** Trung tâm trợ giúp tìm theo tác vụ, hướng dẫn xử lý mic/audio/đồng bộ/quota, liên kết báo lỗi khi có WEB-28, giới thiệu dự án và changelog theo phiên bản. Trang ủng hộ tự nguyện có mục đích, phương thức được cấu hình, QR có thể phóng to và nội dung thay thế, sao chép thông tin đã duyệt.
- **Cải tiến** Admin xem trước, bật/tắt và kiểm tra thông tin hiển thị. Trạng thái chưa cấu hình phải trung thực. Giữ tách biệt với Plus, Shop và thanh toán. Không bịa người nhận, tự xác nhận đã chuyển tiền, hiển thị tên người ủng hộ hay cấp quyền lợi khi chưa có chính sách.
- **Thử** Tắt/bật với dữ liệu thử vô hiệu ngoài môi trường test, QR không tải, sao chép bị chặn, link không hợp lệ, màn hình hẹp và thay đổi cấu hình. Không chuyển tiền thật. Xác minh ví và quyền không đổi. Ghi rõ nếu kênh thật chưa cấu hình.

### Đợt 7 · Tích hợp và phát hành

<a id="web-30"></a>
#### WEB-30 · Một tài khoản trên nhiều thiết bị

- **Đọc** MOB-31–32, `assessment/assessment-draft-store.ts`, `vocabulary/practice-session-store.ts`, `curriculum/curriculum-launcher.ts`, lưu lượt Shadowing và các endpoint phiên. Rà [luồng liên kết](#flows).
- **Làm** Phân biệt mở đúng mục, khôi phục đúng phiên và bản nháp chỉ ở máy cũ. Khôi phục phần đã xác nhận của Grammar, TOEIC, Vocabulary, Lesson, ghi chú và trang bị. Nếu cần, bổ sung hợp đồng và cập nhật Mobile tương ứng. Khi có nhiều phiên hợp lệ, cho chọn. Không reset đồng hồ thi khi đổi máy.
- **Cải tiến** Hiện thời điểm lưu, thiết bị có thay đổi chưa gửi khi biết được, so sánh trạng thái, tải lại an toàn và xác nhận trước khi bỏ nháp. Chỉ tiếp tục thi tính giờ khi xác định được thời gian còn lại đáng tin cậy.
- **Thử** Hai tab chung phiên, hai [browser context độc lập](https://playwright.dev/docs/browser-contexts), sau đó Web ↔ Mobile thật hoặc emulator nối cùng Core. A lưu, B tiếp tục và nộp, A gửi muộn. Kiểm tra không mất đáp án đã lưu, không nhân đôi thời gian, thưởng, giao dịch hoặc lộ dữ liệu. Ghi riêng bằng chứng từng loại môi trường.

<a id="web-31"></a>
#### WEB-31 · Hoàn thiện từng màn hình

- **Đọc** [Yêu cầu phi chức năng](../requirements/non-functional.md), [phiếu QA Mobile](../../apps/mobile/QA.md), [CI](../../.github/workflows/ci.yml), manifest, bundle, chính sách cache và phục vụ SPA.
- **Làm** Kiểm kê mọi route/tác vụ, loại bỏ đường cụt, sửa tràn, focus, trạng thái tải, bố cục hẹp, contrast, audio và dịch thiếu. Tối ưu chia mã, tải ảnh/media, danh sách dài, số request, phản hồi khi gõ và dọn tài nguyên. Cân nhắc cài Web như ứng dụng khi có lợi, giữ bản thu, đề và dữ liệu riêng khỏi cache dùng chung.
- **Cải tiến** Đo trước/sau cùng cấu hình trên bài dài, cả đề 200 câu, từ điển lớn và kho vật phẩm. Theo dõi lỗi có mã đối chiếu, che dữ liệu nhạy cảm. Rà quyền, callback, cấu hình môi trường, upload, nội dung HTML, URL sâu và session hết hạn.
- **Thử** Chromium, Firefox, WebKit, kiểm tra thêm thiết bị thật với mic/media khi có thể. Thử mạng chậm, offline rồi online, tab nền, keyboard, trình đọc màn hình, zoom, giảm chuyển động và bộ theme. Ghi số đo và điều kiện đo, không tự đặt KPI thay OQ-003.

<a id="web-32"></a>
#### WEB-32 · Nghiệm thu cuối

- **Đọc** Toàn bộ ô và bằng chứng, bản đồ Mobile đã cập nhật, các thay đổi Mobile/Core từ WEB-01, yêu cầu chủ quản và điều kiện phát hành liên quan MOB-33.
- **Làm** Đối chiếu lại từ route tới hành vi, bổ sung mọi thiếu sót kể cả phát sinh trong thời gian triển khai. Rà từng cải tiến Web và phần đã hoãn. Chạy lại [ma trận bên dưới](#flows) trên bản tích hợp. Kiểm tra bản dựng được phục vụ giống triển khai, đăng nhập thật trên môi trường thử và cách quay lui khi có lỗi. Cập nhật hướng dẫn phát triển, kiểm thử, cấu hình và vận hành.
- **Thử** Chạy E2E và `make check` trên thay đổi cuối. Ghi kết quả riêng của các bài không nằm trong Makefile. Phân biệt môi trường mô phỏng với đánh giá chất lượng AI, mic, thanh toán và thiết bị. Không coi việc triển khai lên production là bước tự động.
- **Đóng** Chỉ tick sau khi 31 gói trước có bằng chứng còn hiệu lực, lỗi hồi quy đã sửa và các điều kiện bắt buộc của bản tích hợp đạt. Ghi bản dựng/HEAD và trạng thái diff, kết quả, giới hạn đã biết, cấu hình còn tắt và phạm vi đã chủ động hoãn.

<a id="flows"></a>
## 6. Luồng liên kết phải chạy lại

Gói tạo ra điểm nối cuối cùng phải chạy luồng tương ứng ngay khi có đủ thành phần. WEB-32 chạy lại trên cùng bản dựng.

| Hành trình | Kết quả cần quan sát |
| --- | --- |
| Đăng ký → onboarding → Home → học → đăng nhập lại | Hồ sơ đúng, không lặp onboarding, quay lại đúng trạng thái |
| Tìm bằng URL → tạo đoạn → đóng tab → kệ cá nhân → chuyển ba hoạt động | Một bài, đúng đoạn, tiến độ và quota đối chiếu được |
| Tra nghĩa từ câu → lưu → chọn bộ → đến hạn → ôn trên thiết bị khác | Đúng nghĩa, nguồn và lịch, thẻ trong bộ chuẩn độc lập |
| Lộ trình → từng loại bài → nộp → bước tiếp → nhiệm vụ | Đúng phạm vi, không nhảy bước hoặc thưởng hai lần |
| Shadowing → mất kết nối → lịch sử → qua hạn → đổi tài khoản | Đúng lượt, không phát lại ngoài quyền hoặc sau hạn |
| TOEIC → resume → nộp → chữa → luyện lại điểm yếu | Đồng hồ, audio, câu cuối, điểm ước tính và lịch sử nhất quán |
| Sổ lỗi → luyện bù → tiến độ → kế hoạch → Home | Nguồn dữ liệu thật, không tự tăng thời gian hay điểm |
| Đọc → ghi chú → lưu từ → viết → mở lại | Không mất liên kết, tôn trọng quyền khi nguồn đổi |
| Nhận thưởng → Shop → mua → trang bị → đổi thiết bị | Sổ, số dư, kho, theme và quyền sử dụng khớp |
| Dùng bảo vệ chuỗi → đổi ngày → Pomodoro | Phân biệt ngày bảo vệ, thời gian học và thời gian nghỉ |
| Báo lỗi/đánh giá → Admin → thông báo → mở lại | Đúng người, đúng nội dung, đúng trạng thái, thống kê không trùng |
| Trợ giúp → Donate → quay lại | Không thay đổi ví, gói hay quyền, an toàn khi thiếu cấu hình |
| Thu hồi Plus hoặc khóa tài khoản → Back, reload, đổi người | Không đọc lại dữ liệu mất quyền từ cache, không gửi nhầm bản nháp |

<a id="log"></a>
## 7. Bàn giao giữa các phiên

**Đang làm** — Chưa bắt đầu triển khai. Khi nhận việc, thay dòng này bằng mã gói, trạng thái, bước đang làm, file đang sửa và thao tác kế tiếp. Sau khi hoàn thành, xóa thông tin dở đã hết hiệu lực.

**Vướng mắc** — Chưa ghi nhận. Với từng gói bị chặn, ghi nguyên nhân, cách tái hiện an toàn, phần đã làm, điều kiện tiếp tục và liên kết câu hỏi mở nếu có. Xóa khỏi mục này khi đã xử lý, giữ kết quả tại nhật ký.

### Nhật ký xác minh

Thêm một mục ngắn cho mỗi gói khi có kết quả. Khi sửa lại, bổ sung kết quả mới nhất và chỉ rõ kết quả nào đã hết hiệu lực. Không dán log thô.

```text
WEB-xx · ngày · HEAD và phạm vi thay đổi chưa commit
Đã đối chiếu Mobile / hành vi bổ sung trên Web / owner và API đã đổi
Lệnh thật và kết quả / môi trường, trình duyệt, viewport / ca đã thao tác và kết quả
Điều chưa kiểm chứng, ngoại lệ được duyệt và phần phải nối ở gói sau
```
