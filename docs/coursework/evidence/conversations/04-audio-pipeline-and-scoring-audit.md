# Phiên 04 · Kiểm tra xử lý âm thanh và phản biện ngưỡng chấm phát âm (Codex)

- **Công cụ:** Codex · **Ngày:** 12/12/2026 (giờ địa phương UTC+7)
- **Tài liệu liên quan:** [Nhật ký AI mục 8](../../ai-usage-log.md#8-hỏi-lại-khi-agent-trả-lời-chưa-đúng-trọng-tâm)
- **Đối chiếu mã nguồn:** [use-audio-player.ts](../../../../apps/mobile/src/media/use-audio-player.ts) · [use-audio-recorder.ts](../../../../apps/mobile/src/media/use-audio-recorder.ts) · [azure_speech.py](../../../../apps/ai-service/app/providers/azure_speech.py)

---

### Phần A · Truy sâu xử lý tín hiệu âm thanh (05:51–05:55 UTC+7)

**Người phát triển:**
> chưa code, xem audio hệ thống đang xử lí phát như nào

**Codex:**
> Mobile đang phát audio bài học theo hai luồng. Bài YouTube phát trực tiếp qua iframe. Bài tạo từ văn bản hoặc file upload tải toàn bộ audio qua Core API, lưu vào cache trên máy, rồi phát file local bằng `expo-audio`.

**Người phát triển (hỏi sâu về biến đổi tín hiệu):**
> ko ý tao xử lí phát âm thanh ý nó xử lí như nào có thay đổi tham số âm thanh gì ko

**Codex:**
> **Có. Khi phát trên Mobile, app đổi tốc độ và bật giữ cao độ khi phát khác `1×`. Trước khi phát, Core còn đổi định dạng audio của bài Text và Audio upload.**
> - Lúc phát file: hỗ trợ `0,5×–2×`. Ở `1×` tắt pitch correction; khác `1×` bật pitch correction (iOS dùng mức `high`). Không tự tăng âm lượng, EQ hay lọc nhiễu.
> - Lúc chuẩn bị file bài học: Core dùng FFmpeg chuyển sang **WAV PCM 16-bit, 16 kHz, mono**.

**Người phát triển (hỏi tiếp về lớp hệ điều hành vs custom):**
> ý tao ko phải logic mà xử lí đầu vào và ra âm thanh nó dùng mặc dịnh hệ thống hay custom lại á

**Codex:**
> Trên **Mobile**, Lyreo giao việc thu và phát cho hệ thống qua `expo-audio`. App tự đặt **định dạng bản thu (`AAC/M4A, mono, 44,1 kHz, 64 kbps`) và chế độ audio session**, còn việc chọn mic và định tuyến dùng mặc định của Expo/OS, chưa áp khử ồn hay lọc vọng.

---

### Phần B · Phản biện công thức chấm phát âm (08:27–08:29 UTC+7)

**Người phát triển (gửi ảnh màn hình kết quả Shadowing):**
> [Image omitted] chưa code cho tôi hỏi cơ chế chấm phát âm này sao tôi cảm giác nó dễ dễ nhỉ

**Codex (phân rã từ điểm ảnh chụp về mã nguồn):**
> **Cơ chế hiện tại khá dễ qua câu, và nhãn “Không có lỗi” trong ảnh đang khen quá mức.** Câu này đạt **91/100** dù âm `/dʒ/` chỉ được **43/100**, vì điểm câu và nhãn lỗi được tính ở cấp khác nhau:
> - **Âm vị:** Azure chấm `/dʒ/` **43**.
> - **Từ:** `language` được **91/100**. Hệ thống chỉ gắn lỗi nếu Azure báo `Mispronunciation` hoặc điểm cả từ `< 60`.
> - **Câu:** Điểm tổng lấy chỉ số thấp nhất (trong 3 chỉ số Chính xác / Lưu loát / Đầy đủ) nhân **60%** cộng hai chỉ số còn lại mỗi cái **20%** (`87×0,6 + 94×0,2 + 100×0,2 = 91`), ngưỡng đạt là **70**, không có điểm sàn cho từng âm vị.

**Người phát triển:**
> vậy là chuẩn hả ko cần sửa giao diện hay be gì hả(chưa code)

**Codex:**
> **Điểm 91 đúng theo công thức hiện tại. Nhãn “Phát âm chuẩn · Không có lỗi” thì nên sửa** trên UI để hiển thị đúng âm vị cần luyện (ví dụ `Luyện thêm /dʒ/`). Chưa dùng một âm vị điểm thấp làm điều kiện đánh trượt ở backend khi chưa có đánh giá đối chiếu trên nhiều bản thu thực tế.

---

### Giá trị đối chiếu CLO2 / CLO3

Phiên hỏi đáp `"chưa code"` cho thấy nhóm chủ động tách bước **kiểm toán công thức AI và tín hiệu âm thanh** khỏi bước sinh code, phát hiện rõ chênh lệch giữa điểm tổng (`91/100`) và âm vị yếu (`43/100`).
