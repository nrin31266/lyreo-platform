# Phiên 05 · Nghiên cứu UX trước khi thiết kế luồng đổi chế độ Vocabulary (Antigravity)

- **Công cụ:** Antigravity (kèm `agent-reach`) · **Ngày:** 08/12/2026 (giờ địa phương UTC+7)
- **Tài liệu liên quan:** [Nhật ký AI mục 4](../../ai-usage-log.md#4-vào-bài-nhanh-và-đổi-chế-độ-mà-không-mất-phiên)
- **Đối chiếu kỹ thuật:** [Commit d7d0a4c](https://github.com/nrin31266/lyreo-platform/commit/d7d0a4c) · [practice-screens.test.tsx](../../../../apps/mobile/src/features/vocabulary/__tests__/practice-screens.test.tsx)

---

### Lượt 1 · Người phát triển đặt bài toán mở (18:48 UTC+7)

> /plan lên kế hoạch cho MOB-13 6 Chế độ Luyện từ vựng, Chế độ MIXED, lát cắt entryIds & Lưu nháp / Resume 24h Đợt 2 Từ vựng P0 XL MOB-11
> MOB-14 Sổ từ cá nhân, Collections CRUD/Move, Collection Picker & Hàng đợi ôn SRS (/due) Đợt 2 Từ vựng P1 L MOB-02, MOB-03, MOB-04, MOB-11 2 task này pro. về cải thiện ui/ux cả phần từ vựng cũ luôn sao cho mày đóng vai là một designer khó tính và 1 người dùng bị khờ mà yêu thích cái đẹp phải dễ dùng và dùng được học tiện lợi nữa có thể sửa be db ... nếu cần

### Lượt 2 · Người phát triển yêu cầu nghiên cứu trước, chưa code (19:02 UTC+7)

> 1. cách nào tiện nhất và hay nhất là được. 2. làm sao họ vào học được nhanh nhất rồi chuyển các chế độ sau cũng đuợc ta cũng ko rõ huhu. /agent-reach tìm hiểu thêm đã chưa code

### Lượt 3 · Antigravity dùng `agent-reach` khảo sát UX & đề xuất Progressive Disclosure

> Mình đã dùng `agent-reach` (`reddit`, `web`) khảo sát phản hồi người học trên `r/languagelearning`, `r/GetStudying`, `r/quizlet` và case study UX của Quizlet, MochiMochi, Anki:
> 1. **Lưu từ vào bộ sưu tập:** Chạm 1 lần để lưu ngay vào bộ mặc định (không chặn mạch học bằng modal 4–8 bước), đồng thời hiện thanh thông báo có nút `[Đổi bộ →]` trong 4–5 giây.
> 2. **Vào học 1 chạm & đổi chế độ:** Không ép qua màn hình cấu hình dài trước khi thấy câu hỏi đầu tiên; cho vào học ngay rồi dùng `PUT /mode` để chuyển chế độ trong cùng phiên mà không phát sinh phiên trùng.

### Lượt 4 · Người phát triển chốt chuyển sang triển khai & kiểm thử (19:21 UTC+7)

> hay đó mấy sơ đồ như vậy nên bỏ nhanh vào docs. thôi triển khai all và test đi làm ui ux cho đẹp đóng vai khó tính nha /goal

---

### Giá trị đối chiếu CLO2 / CLO3

- Người phát triển dừng agent ở bước lập kế hoạch và yêu cầu `agent-reach` khảo sát UX trước khi viết code.
- Tiêu chí mơ hồ *"vào học nhanh nhất"* được cụ thể hóa thành hợp đồng kỹ thuật `PUT /mode` đổi chế độ trên cùng session và kiểm chứng tại [practice-screens.test.tsx](../../../../apps/mobile/src/features/vocabulary/__tests__/practice-screens.test.tsx).
