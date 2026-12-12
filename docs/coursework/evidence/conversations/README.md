# Trích đoạn hội thoại phát triển gốc (đã ẩn thông tin nhạy cảm)

Thư mục này lưu các trích đoạn đa lượt từ lịch sử làm việc của nhóm với **Claude Code**, **Codex** và **Antigravity** trên workspace `lyreo-platform` để người chấm đối chiếu trực tiếp ngay trong repository thay vì chỉ xem trích dẫn ngắn hoặc tìm trên máy phát triển.

## Quy ước trích xuất & bảo vệ dữ liệu riêng tư

- Giữ nguyên văn câu lệnh của người phát triển (kể cả lỗi chính tả, cách viết tắt).
- Lược bỏ lời nhắc hệ thống (`system prompt`), đầu ra đọc file thô và các phần trùng lặp để giữ dung lượng gọn.
- Thay đường dẫn cục bộ trên máy phát triển bằng `<workspace>/`, ẩn đường dẫn ảnh tạm cục bộ thành `[Image omitted]`, không lưu khóa API, token hay thông tin tài khoản cá nhân.
- Mọi trích đoạn đều gắn liên kết đối chiếu tới commit hoặc bộ kiểm thử tương ứng trong repository.

## Danh mục phiên

| Tệp | Công cụ | Thời điểm (UTC+7) | Chủ đề | Đối chiếu mã nguồn / kiểm thử |
|---|---|---|---|---|
| [01-curriculum-false-completion.md](01-curriculum-false-completion.md) | Claude Code | 27/11/2026 | Agent báo hoàn thành 4 hạng mục Curriculum nhưng lát cắt TOEIC/Grammar và mã lộ trình vẫn thiếu | [Commit 4c6ef93](https://github.com/nrin31266/lyreo-platform/commit/4c6ef93) · [CurriculumPage.test.tsx](../../../../apps/admin-web/src/pages/curriculum/CurriculumPage.test.tsx) |
| [02-flashcard-gesture-iteration.md](02-flashcard-gesture-iteration.md) | Codex | 08/12/2026 | Phản biện UI/UX qua 5 vòng để tách thao tác chạm lật thẻ khỏi vuốt chuyển thẻ | [Commit afb923f](https://github.com/nrin31266/lyreo-platform/commit/afb923f), [fb1a71d](https://github.com/nrin31266/lyreo-platform/commit/fb1a71d) · [flashcard-screens.test.tsx](../../../../apps/mobile/src/features/vocabulary/__tests__/flashcard-screens.test.tsx) |
| [03-youtube-ad-timing-repro.md](03-youtube-ad-timing-repro.md) | Antigravity | 11–12/12/2026 | Truy vết lỗi YouTube pre-roll ad làm lệch mốc karaoke và cắt sớm Dictation/Shadowing | [Commit 5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) · [media-components.test.tsx](../../../../apps/mobile/src/test/media-components.test.tsx) |
| [04-audio-pipeline-and-scoring-audit.md](04-audio-pipeline-and-scoring-audit.md) | Codex | 12/12/2026 | Hỏi phản biện sâu về xử lý tín hiệu âm thanh và công thức chấm phát âm 91/100 dù âm vị `/dʒ/` chỉ đạt 43 | [use-audio-player.ts](../../../../apps/mobile/src/media/use-audio-player.ts) · [azure_speech.py](../../../../apps/ai-service/app/providers/azure_speech.py) |
| [05-mob13-14-ux-research-and-handoff.md](05-mob13-14-ux-research-and-handoff.md) | Antigravity | 08/12/2026 | Dùng `agent-reach` khảo sát UX trước khi code MOB-13/14 (6 chế độ từ vựng, đổi chế độ trong phiên) | [Commit d7d0a4c](https://github.com/nrin31266/lyreo-platform/commit/d7d0a4c) · [practice-screens.test.tsx](../../../../apps/mobile/src/features/vocabulary/__tests__/practice-screens.test.tsx) |
