# Phiên 02 · Sửa flashcard và vùng thao tác qua nhiều vòng phản hồi (Codex)

- **Công cụ:** Codex · **Ngày:** 08/12/2026 (giờ địa phương UTC+7)
- **Tài liệu liên quan:** [Nhật ký AI mục 5](../../ai-usage-log.md#5-sửa-flashcard-qua-nhiều-vòng-phản-hồi)
- **Đối chiếu kỹ thuật:** [afb923f](https://github.com/nrin31266/lyreo-platform/commit/afb923f) · [fb1a71d](https://github.com/nrin31266/lyreo-platform/commit/fb1a71d) · [flashcard-screens.test.tsx](../../../../apps/mobile/src/features/vocabulary/__tests__/flashcard-screens.test.tsx)

---

### Vòng 1 · Người phát triển (01:41 UTC+7)

> mấy bag loại từ sai á nó thiếu từ và các nhãn độ khó hình như còn chưa khác màu. còn thẻ plus thì chưa có gì khác biệt và m lên plan tìm kiếm các component trợ giúp và tự code đi nó chưa giống lật thẻ và thao tác kéo thẻ gì cả

### Vòng 1 · Codex (01:46 UTC+7)

> Mình đã sửa nhãn và làm lại **thẻ ghi hai mặt** trong luồng học thật.
> - **Từ loại** đã có nhãn tiếng Việt và tiếng Anh cho cả **11 mã** trong bộ Từ vựng local. `int` giờ hiện **Thán từ**.
> - **Thẻ ghi** giờ bám theo ngón tay khi kéo ngang. Kéo ngắn hoặc hủy kéo thì thẻ về chỗ cũ. Chạm hoặc kéo đủ xa sẽ xoay sang mặt nghĩa. Bốn nút đánh giá vẫn là thao tác ghi lượt ôn, nên kéo nhầm không đổi lịch SRS.

### Vòng 2 · Người phát triển (01:48 UTC+7)

> ý là ko đúng ý ta thẻ thường mặt sau nó phải nhiều thông tin chứ ko cần đi ấn mấy cái dưới đâu bạn à :)) n ta học nhanh nhìn nhanh ải rảnh và căn giữa thẻ vào giữa và tìm thư viện có ko tự làm nhìn hiệu ứng ko ổn lắm

### Vòng 2 · Codex (01:53 UTC+7)

> Mình đã bỏ bước bấm **Chi tiết**. Lật thẻ là đọc ngay **phiên âm, từ loại, nghĩa và ví dụ**. Nút lưu từ nằm cạnh từng nghĩa. Nếu nội dung dài thì cuộn ngay trong mặt sau. Thẻ được căn giữa vùng học, hai mặt dùng cùng một khung và các nút chấm vẫn ở dưới.
> *(Tự nhận định thành thật giới hạn: "331 test đạt... Cảm giác kéo, cuộn và hiệu ứng 3D vẫn chưa được kiểm tra trực tiếp trên thiết bị.")*

### Vòng 3 · Người phát triển (01:57 UTC+7 — gửi 2 ảnh tham chiếu mật độ thông tin)

> [2 Images omitted] tuy show mà ko tới cỡ nớ thường show 1 nghĩa kèm ví dụ đồ thôi mà . và sao các ipa ô nhìn nó cồng kềnh mà loading còn có chữ bên ngoài khiến cứ giật giật măth trước sau thường là vậy nhưng có thêm nghĩa tiếng việt mà biến tấu lại sao sao chút ta cũng ko rõ nữa

### Vòng 3 · Codex (02:01 UTC+7)

> Mình đã rút flashcard về kiểu **lật là đọc nhanh**.
> - **Mặt trước** có ảnh nhỏ nếu có, từ, từ loại và một hàng phát âm. IPA Anh–Anh và Anh–Mỹ trùng nhau thì chỉ hiện một lần, vẫn nghe được từng giọng.
> - **Mặt sau** giữ phần đầu gọn và thêm đúng **một nghĩa, một câu ví dụ**.
> - **Lúc tải âm thanh**, spinner thay loa ngay trong cùng vị trí. Mình đã bỏ dòng trạng thái ngoài thẻ để nó không đẩy bố cục khi tải.

### Vòng 4 · Người phát triển (02:07 UTC+7 — chốt tách lật thẻ với chuyển thẻ)

> [2 Images omitted] nó kiểu kiểu này nè trông mượt lắm ấn vào là xoay ấn vào là xoay lai và có truowcj sang thẻ tiếp theo và thẻ ngoài trước nếu có ko cần ấn học trông khá hay. và image nó load nhanh lắm hầu như ko thấy load. kèm loại từ mình vẫn đang lỗi như giới là gì và nó cũng bị lêhcj

### Vòng 4 · Codex (02:09 UTC+7)

> Thẻ giờ hiện ngay khi mở **bài từ vựng** có dữ liệu. Chạm vào từ hoặc ảnh để lật qua lại. Vuốt trái sang thẻ sau, vuốt phải về thẻ trước. Hai nút mũi tên cũng làm được việc đó. Duyệt nhanh không ghi điểm hay đổi lịch ôn.
> Nhãn **“giới”** giờ hiện đầy đủ là **“Giới từ”**, với huy hiệu căn giữa theo hàng chữ.

### Vòng 5 · Người phát triển (02:19 UTC+7 — phát hiện lỗi vùng chạm thật)

> kéo nó chả qua và chỉ thấy lật lại và chạm thẳng thẻ sau nó ko quay về thẻ trước và làm như trong ảnh đi thẻ sau ko có ảnh kèm cái nguồn nguồn dell gì á đừng có lúc nào cũng show nữa bỏ hẳn đi bỏ nó 1 trang trong profile chỗ gần cài đặt á

### Vòng 5 · Codex (02:23 UTC+7)

> Đã sửa thẻ từ: **vuốt ngang để đổi thẻ**, chạm vào từ, nghĩa hoặc ví dụ để lật qua lại. Mặt sau bỏ ảnh, giữ một nghĩa và một ví dụ song ngữ. Vuốt trong phiên ôn không tự chấm điểm.
> Nguồn Từ vựng đã chuyển về **Hồ sơ → Nguồn & giấy phép**, ngay cạnh **Cài đặt**.
> Mình đã vuốt sang thẻ kế và chạm phần nghĩa để lật lại trên giả lập Android. 333 test, typecheck và `make validate` đều đạt.

### Vòng 6 · Người phát triển & Codex (02:27–02:30 UTC+7 — đo khung hình Android trước khi mở PR)

> **Người phát triển:** nó cứ lag lag sao á thôi tôi mệt rồi check lại lần nữa sửa kèm coi chỗ giấy phép nguồn đó ổn cho cả dự án rồi tạo pr cho tôi
> **Codex:** Đã mở [PR #57](https://github.com/nrin31266/lyreo-platform/pull/57) vào `main`. Lượt đo giả lập cho thấy thời gian khung hình p95 giảm từ **48 xuống 32 ms**, nhưng tỷ lệ khung bị khựng vẫn tăng trong mẫu đó. Chưa thể kết luận đã hết lag.
