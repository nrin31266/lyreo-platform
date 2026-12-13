# MOB-27 · Phiếu kiểm thử ứng dụng

Dùng một bản phiếu cho **một bản dựng**. Không suy ra kết quả chạy trên thiết bị từ Jest, Expo export hay kiểm thử HTTP.
Các tiêu chí gốc nằm ở [handoff Mobile, mục 5 và 8](../../docs/mobile/HANDOFF_AND_BACKLOG.md).
Chỉ dùng tài khoản và dữ liệu kiểm thử. Không đưa token, email, bản thu âm, ảnh cá nhân hay log thô lên PR.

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
