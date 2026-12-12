# Quy trình thử nghiệm khả dụng cỡ nhỏ (Formative Usability Pilot · Mobile)

Tài liệu này quy định quy trình dùng thử có cấu trúc cho **3–6 người học thật** trên ứng dụng Lyreo Mobile (emulator hoặc điện thoại Android qua USB kết nối stack local thật).

## 1. Mục tiêu

- Kiểm chứng định lượng các giả thuyết thiết kế từ [discovery.md](../../product/discovery.md):
  1. Người học có nghe lại đúng một câu mục tiêu mà **không phải kéo thanh tua thủ công** không?
  2. Gợi ý theo tiền tố trong Dictation có giúp người học tự sửa chỗ thiếu/thừa từ trước khi bấm xem toàn bộ đáp án không?
  3. Luồng Shadowing thu âm và phục hồi khi gặp lỗi mạng / thu lại có rõ ràng và tránh trùng lượt không?
  4. Người học có tra và lưu đúng nghĩa mục từ vào bộ cá nhân không?
- **Bắt buộc ghi nhận các ca vướng mắc hoặc lỗi thật** để làm đầu vào cải tiến.

## 2. Nguyên tắc đạo đức & riêng tư

- Chỉ gán mã ẩn danh `P01`, `P02`, ... (hoặc tên hiển thị ngắn nếu người tham gia đồng ý).
- **Không** thu thập email, mật khẩu, hoặc commit file ghi âm cá nhân vào repository.
- Không hướng dẫn trước đáp án cho người thử; người quan sát chỉ bấm giờ, đếm số lần tua tay / mở gợi ý và ghi lại lời nhận xét nguyên văn.

## 3. Bốn tác vụ chuẩn (10–15 phút / người)

| Tác vụ | Hướng dẫn cho người thử | Chỉ số ghi nhận |
|---|---|---|
| **T1 · Nghe & phát lại câu** | Mở 1 bài học có audio, nghe đoạn mẫu và phát lại đúng câu mục tiêu 2 lần | Hoàn thành (Y/N), thời gian (giây), **số lần tự kéo thanh tua tay** |
| **T2 · Dictation với gợi ý tiền tố** | Chép 3 câu trong chế độ Dictation (thử bỏ sót 1 từ hoặc thêm 1 từ cuối) | Hoàn thành (Y/N), số lần bấm gợi ý, số lần mở toàn bộ đáp án |
| **T3 · Shadowing & thử lại** | Thu âm 1 câu, gửi chấm, xem điểm từ/IPA; thực hiện 1 lần thu lại hoặc thử lại khi mất kết nối tạm thời | Hoàn thành (Y/N), cảm nhận độ trễ (1–5), lỗi gặp phải (nếu có) |
| **T4 · Tra từ & lưu đúng nghĩa** | Chạm 1 từ được chú thích, chọn 1 nghĩa cụ thể và lưu vào bộ cá nhân | Hoàn thành (Y/N), thời gian (giây) |

Sau 4 tác vụ, người thử chấm nhanh **2 câu UMUX-Lite (1–7)**:
1. *Các chức năng của ứng dụng đáp ứng đúng nhu cầu luyện nghe–nói của tôi.* (1–7)
2. *Ứng dụng này dễ sử dụng.* (1–7)

Và trả lời bắt buộc: **“Điểm nào làm bạn thấy chậm, khó hiểu hoặc gặp lỗi trong lúc thử?”**

## 4. Công cụ ghi nhanh & tổng hợp

- Mở [tools/research/usability_pilot_app.html](../../../tools/research/usability_pilot_app.html) trên trình duyệt để ghi trực tiếp từng phiên và tải về `docs/coursework/evidence/usability-pilot-results.json`.
- Chạy `python3 tools/research/analyze_human_eval.py` để tính trung vị thời gian, tỷ lệ hoàn thành, điểm UMUX-Lite (quy đổi 0–100) và bảng ca lỗi.
