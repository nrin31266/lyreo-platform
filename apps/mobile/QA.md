# MOB-27 · Phiếu kiểm thử ứng dụng

Dùng một bản phiếu cho **một bản dựng**. Không suy ra kết quả chạy trên thiết bị từ Jest, Expo export hay kiểm thử HTTP.
Các tiêu chí gốc nằm ở [handoff Mobile, mục 5 và 8](../../docs/mobile/HANDOFF_AND_BACKLOG.md).
Chỉ dùng tài khoản và dữ liệu kiểm thử. Không đưa token, email, bản thu âm, ảnh cá nhân hay log thô lên PR.

## Hợp đồng báo cáo ma trận

Khi chạy WEB-32 hoặc MOB-27, lưu một JSON báo cáo riêng ngoài checkout theo schema `1`.
File phải ghi `appSha`, `coreSha`, `recordedAt`, ba thiết bị `android-emulator`,
`android-real`, `iphone` và đủ 15 `flow` theo bảng ở mục 3. Mỗi kết quả thiết bị dùng
`PASS`, `FAIL` hoặc `BLOCKED` và luôn có chuỗi `evidence`. Với `BLOCKED`, chuỗi này phải
nêu blocker môi trường cụ thể. Với `PASS` hoặc `FAIL`, chuỗi này phải trỏ tới bước đã thao tác
và bằng chứng đã lưu ngoài repo.

Kiểm tra báo cáo bằng lệnh dưới đây. Lệnh mặc định trả mã lỗi nếu còn ô `FAIL` hoặc `BLOCKED`,
do đó không thể dùng báo cáo chưa đủ để đóng gate. Có thể dùng `--allow-blocked` cho bản nháp
trong lúc thu thập bằng chứng.

```bash
pnpm --filter @lyreo/mobile qa:verify -- /absolute/path/mobile-qa.json
```

Validator chỉ kiểm tra cấu trúc và trạng thái được ghi. Nó không suy ra kết quả thiết bị từ
Jest, Expo export, kiểm thử HTTP hay bản dựng chưa cài trên máy.

## 1. Kiểm tự động

Từ thư mục gốc, dùng phiên bản Node và pnpm của repo, cài theo lockfile. Cấu hình bốn giá trị công khai theo [README](README.md).
Ghi SHA trước khi chạy, kiểm tra lại sau khi chạy. Nếu cây làm việc không sạch, ghi rõ thay đổi hoặc chạy lại trên một checkout sạch.

```bash
git rev-parse HEAD
git status --short
pnpm install --frozen-lockfile
pnpm --filter @lyreo/mobile typecheck
pnpm --filter @lyreo/mobile test
make validate
make verify-java
```

Có thể dùng kết quả job Java trên cùng SHA thay cho chạy lại trên máy. Phân biệt **bị chặn do môi trường** với **thất bại do sản phẩm**.
Để kiểm tra đóng gói ngoài Jest, chạy riêng trong Bash từ thư mục gốc:

```bash
(
  set -eu
  output=$(mktemp -d)
  cd apps/mobile
  for platform in android ios; do
    pnpm exec expo export --platform "$platform" --max-workers 1 --output-dir "$output/$platform"
    node scripts/verify-export.mjs "$platform" "$output/$platform"
  done
)
```

Lưu kết quả JSON kèm SHA. Script kiểm tra cấu trúc và checksum Hermes, đọc từng tài nguyên theo mã nội dung của Metro.
Đây không phải kiểm tra chữ ký, cài đặt APK/IPA, tốc độ khung hình hay kết nối dịch vụ.

## 2. Chuẩn bị thiết bị

1. Chuẩn bị Core, PostgreSQL, Keycloak và dữ liệu học theo [quy trình phát triển](../../docs/DEVELOPMENT.md). Cần hai người học thử, quyền Free/Plus và lộ trình có đủ năm loại nội dung. Chỉ dùng dịch vụ giọng nói/Tutor đã được phép dùng với dữ liệu thử.
2. Android Emulator: `make android-check`, kiểm tra từng dòng SDK, AVD, adb và tăng tốc. Nếu thiếu AVD, chuẩn bị theo [README](README.md), rồi chạy `make emu`. Ở terminal khác, `make android`, `make mobile`, nhấn `a`. Metro dùng 8082; Core dùng `10.0.2.2:8080`.
3. Android vật lý: chọn đúng thiết bị đã cấp phép trong `adb devices -l`, dùng chuyển tiếp USB 8080 và 8082 như README, đổi Core sang `http://localhost:8080` và khởi động lại Metro. iPhone: dùng Dev Client đã được cấp phép, kết nối Metro và Core qua mạng có thể truy cập từ máy. Không dùng Expo Go.
4. Trên mỗi máy, mở mới ứng dụng, thử gửi biểu mẫu trống và kiểm tra lỗi tại trường. Xác nhận đây là giao diện ứng dụng, không phải màn hình chọn máy chủ của Dev Client. Đăng nhập và lặp lại sau khi đóng hẳn ứng dụng.

## 3. Ghi kết quả thực địa

Sao chép bảng dưới vào báo cáo riêng. Mỗi ô ghi `PASS`, `FAIL` hoặc `BLOCKED` cùng mã bằng chứng; `—` là **chưa thử**.
Ghi ngày, người chạy, SHA ứng dụng/Core, cấu hình dịch vụ, thiết bị + OS, bước tái hiện và kết quả thực tế. Thử lỗi có kiểm soát trên môi trường QA, không gây tải hàng loạt lên dịch vụ thật.

| Thao tác và điều cần nhìn thấy | Android Emulator | Android thật | iPhone |
|---|---|---|---|
| Đăng nhập → onboarding → Home → đăng ký lộ trình; tiếp tục đúng bước sau mở lại | — | — | — |
| LESSON: Watch, Dictation, Shadowing theo câu được giao; ghi âm, nghe lại, chấm và trả tiến độ đúng mục | — | — | — |
| VOCABULARY_REVIEW: đúng Unit, đủ từ; thử lại từ sai không nhận hoàn tất thay cho cả bài; flashcard không thay Unit | — | — | — |
| GRAMMAR_PRACTICE: đúng chủ đề con và số câu, lưu nháp, nộp và xem lại đáp án | — | — | — |
| TOEIC_DRILL: đúng phần và đạt tối thiểu số câu; TOEIC_TEST: làm đề riêng, kiểm tra đồng hồ/nghe/đọc và nộp | — | — | — |
| Sau mỗi lần nộp: chỉ đi tiếp khi Core xác nhận; mất mạng, thử lại, đổi máy, nhánh phụ, bước cuối và Home khớp | — | — | — |
| Tra từ trong bài, phát âm, lưu/đổi bộ, xem từ đến hạn; đổi tùy chọn học, kiểm tra áp dụng vào phiên mới | — | — | — |
| Nhận thưởng một lần; đối chiếu XP, chuỗi ngày UTC, sổ kim cương; lọc thư chưa đọc và kiểm tra huy hiệu Home | — | — | — |
| Từ điểm yếu mở đúng bài luyện; hỏi Tutor ở bài học/từ điển/đáp án, kiểm ngữ cảnh và lịch sử | — | — | — |
| Hồ sơ, đích TOEIC, ảnh có xoay EXIF, quyền camera/mic, gói Free/Plus; 400/413 không gửi lại ảnh lỗi | — | — | — |
| 401 thu hồi: kết thúc phiên, xóa dữ liệu; đăng nhập người thứ hai không thấy dữ liệu cũ. 403: phân biệt từ chối, thiếu quyền, hết hạn mức | — | — | — |
| 409 khi hai máy cùng học: tải lại bản mới, không ghi đè câu đã chấm; phản hồi lặp có quota null không xóa hạn mức đã biết | — | — | — |
| 429 ở từng nhóm media/chat/speech/lesson/general: thời gian chờ đúng và nhóm khác vẫn hoạt động | — | — | — |
| VI/EN, sáng/tối, chữ lớn, màn hình nhỏ: toast không che nút, bàn phím không chắn thao tác, cuộn từ điển và chuyển bài không mất vị trí | — | — | — |
| Chuyển mạng, chạy nền, trở lại, dọn cache và đăng xuất khi còn tải; kiểm tra âm thanh và nội dung không rò sang phiên sau | — | — | — |

Đo giật khung hình trên bản dựng tương đương phát hành, không dùng thời gian chạy Jest. Chỉ đóng MOB-27 khi các gate và bằng chứng bắt buộc đã đầy đủ. Không ghi PASS cho ô chưa chạy hoặc chỉ có dữ liệu giả lập.

## 4. Nhật ký bàn giao ngày 14/12/2026

Codex kiểm thử trên nhánh QA tích hợp main `163e02a5` (Core local). Mã Mobile và test ở `a84d70d2`.
Lượt chạy Dev Client dùng Metro trong lúc chỉnh sửa. Các màn đã sửa được mở lại để đối chiếu.
Phần cập nhật kiểm tra hết hạn khi trở lại ứng dụng được kiểm bằng mã và test tự động, chưa thử chạy nền trên máy.

| Phạm vi | Kết quả quan sát |
|---|---|
| Android 16 Emulator, 1080 × 2400, 420 dpi, Core local | Đăng nhập bằng tài khoản thử Free, tải lại ứng dụng, mở đủ năm tab, xem lộ trình, nhiệm vụ, tiến độ, gói, cài đặt và danh sách ảnh đại diện. |
| Bài học và kho từ | Mở thư viện, chọn Xem và nghe, thấy transcript và thời lượng audio. Mở danh sách bộ từ và bài trong bộ. |
| VI tối, EN sáng, hệ số chữ 1 và 1,35 | Kiểm tra tên tab, nút ôn từ, thẻ Part 5, nhãn độ khó và nội dung thông báo. Nền thanh tab che nội dung cuộn bên dưới. Đã trả thiết bị về VI tối và cỡ chữ ban đầu. |
| Từ điển và Tutor ở thanh công cụ | Tra “quarterly”, mở nghĩa rồi quay lại vẫn thấy truy vấn và bốn kết quả. Chọn câu hỏi gợi ý, mở lịch sử rồi quay lại vẫn thấy bản nháp. Chưa gửi yêu cầu tới nhà cung cấp AI. |
| Kiểm thử tự động | TypeScript đạt. 399 ca Jest trong 50 bộ và 295 ca logic đạt. Bao gồm năm loại bước lộ trình với dữ liệu giả lập, kiểm tra xung đột, hủy khi rời phiên và phát lại đúng số giây sau lỗi mạng. |
| Expo export và kiểm tra Hermes v98 | Android 10.374.827 byte, 83 tài nguyên. iOS 10.142.122 byte, 79 tài nguyên. Cả hai qua kiểm tra checksum. |

**Còn thiếu để nghiệm thu thực địa** — Chưa có Android thật hoặc iPhone kết nối. Cần chạy trọn các hàng mục 3, gồm nộp bài qua cả năm loại nội dung, đổi tài khoản và thiết bị, mất mạng, lỗi HTTP có kiểm soát, quyền mic/camera, xử lý giọng nói, Tutor trực tuyến và đo khung hình trên bản gần phát hành. Các quan sát riêng lẻ ở trên chưa đủ để đánh dấu đạt cả hàng.
