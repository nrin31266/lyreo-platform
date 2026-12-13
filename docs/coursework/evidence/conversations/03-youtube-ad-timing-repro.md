# Phiên 03 · Thu hẹp lỗi quảng cáo YouTube và Upload FormData trên Android (Antigravity)

- **Công cụ:** Antigravity · **Ngày:** 11–12/12/2026 (giờ địa phương UTC+7)
- **Tài liệu liên quan:** [Nhật ký AI mục 7](../../ai-usage-log.md#7-từ-nhận-xét-phụ-đề-lệch-đến-ca-tái-hiện-lỗi)
- **Đối chiếu kỹ thuật:** [e6c0ee9](https://github.com/nrin31266/lyreo-platform/commit/e6c0ee9) · [5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad) · [media-components.test.tsx](../../../../apps/mobile/src/test/media-components.test.tsx)

---

### Lượt 1 · Người phát triển báo lỗi ban đầu (11/12/2026, 03:27 UTC+7)

> /plan về trang nói nhại giao diện thật sự chưa ổn/ xấu... thứ 2 api gửi chấm điểm tôi vừa submit bị lỗi gì đó... và xem lại auto next và dừng cho đúng chứ đang lỗi đó...

### Lượt 2 · Antigravity tìm ra nguyên nhân lỗi upload Shadowing

> 1. **Lỗi API chấm điểm Shadowing khi bấm gửi:** Kiểm tra `/actuator/metrics/http.server.requests` và DB `lyreo_dev` (`learner_pronunciation_attempt` = 0 dòng) cho thấy request `POST .../shadowing/.../attempts` **chưa từng tới server**.
> 2. **Nguyên nhân:** Expo SDK 55 thay `globalThis.fetch` bằng `expo/fetch`. Hàm `convertFormDataAsync()` chỉ chấp nhận `Blob` hoặc object có hàm `.bytes()`, nên object `{ uri, name, type }` kiểu cũ ném lỗi `Unsupported FormDataPart implementation` trước khi request rời thiết bị.

### Lượt 3 · Người phát triển thu hẹp lỗi đồng bộ YouTube (11/12/2026, 04:05 UTC+7)

> tràn kho từ nên để sao cho hợp lí. chế độ phụ đề lâu lâu cảm giác nó active sai câu. và coi cả 3 chế độ nút phát và đang phát đồng bộ chuẩn youtube... nói chung đồng bọ dừng ở youtube vẫn ko dừng trước câu kiểu cái nút player nó lệch youtube quá...

### Lượt 4 · Người phát triển chỉ rõ tình huống quảng cáo (11/12/2026, 05:02 UTC+7)

> chỗ nghe phụ đề khi gặp quảng cáo nó còn lỗi tự hight light mấy câu dưới dù còn quảng cáo. sao nó lại bị quảng cáo ta bỏ hẳn ra được không... và phần nói nhại khi ấn lại nút thu âm nó lỗi ko thu được mà tắt ngay đó...

### Lượt 5 · Người phát triển phát hiện lỗi quảng cáo đầu video (12/12/2026, 07:52 UTC+7)

> chỗ phần video bị quảng cáo vẫn chưa ổn nhỉ mày test thử cái video đầu á bị quảng cáo chế độ chép chính tả hay shadowing đều chưa kịp phát câu đã bị dừng. và cả chế độ xem phụ đề cũng vạy nó nhầm time hay sao á nó vẫn chạy chữ dưới dù chưa hết phụ đề cái tí nó nhảy ngược lại =))

### Lượt 6 · Antigravity bắt payload thật trên Android WebView & vá triệt để (`5a812ad`)

> Khi test video đầu tiên (*Where did English come from?*, `videoId: YEaSxhcns7Y`) có quảng cáo `Sponsored` đầu video:
> - YouTube IFrame API hiện tại vẫn trả `getDuration() = 293` (độ dài video thật) và `getVideoUrl()` chứa đúng `YEaSxhcns7Y` ngay cả **trong lúc đang phát quảng cáo**, nhưng `getCurrentTime()` lại chạy theo đồng hồ quảng cáo (`0 → 15.08s`) rồi nhảy ngược về `0:00` khi vào video chính.
> - Vì thế `isAdSnapshot` cũ luôn trả `false` → **Xem & nghe** nhảy nhầm sang câu `0:06` giữa quảng cáo rồi nhảy ngược lại khi hết quảng cáo; còn **Chép chính tả** và **Nói nhại** bị `stopAtMs` (`10.38s` cho câu 1) cắt ngang giữa lúc quảng cáo đang chạy.
> - Ngoài ra, đúng lúc chuyển từ quảng cáo sang video chính: (1) có 1 frame chuyển tiếp `currentTime` vẫn giữ `15.081s` dù `progressState.current = 0`, (2) `PLAYER_STATES.ENDED` / `PLAYER_STATES.PAUSED` tạm thời ngay sau `seekTo` làm dừng video vừa tua tới.

---

### Giá trị đối chiếu CLO2 / CLO3

- Người phát triển không chấp nhận bản vá ban đầu chỉ kiểm tra `getDuration()`; tiếp tục chỉ đúng ca lỗi thực tế ở video đầu tiên có pre-roll ad.
- Lỗi được tái hiện bằng ca test `preserves seek/stopAtMs across ad end` trong [media-components.test.tsx](../../../../apps/mobile/src/test/media-components.test.tsx) tại commit [5a812ad](https://github.com/nrin31266/lyreo-platform/commit/5a812ad).
