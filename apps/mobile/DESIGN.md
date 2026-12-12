# Lyreo Mobile

## Overview

Lyreo phục vụ người học tiếng Anh qua nghe, nhại, tra từ và luyện theo mục tiêu. Dùng câu tiếng Anh, phiên âm, đoạn nghe và hành động học làm điểm nhìn chính. Lyrebird xuất hiện ở cửa vào bài, lúc chưa có nội dung và lúc hoàn thành. Các màn chính dùng Be Vietnam Pro để thống nhất tiếng Anh và dấu tiếng Việt. Raleway vẫn có mẫu so sánh trong UI Kit.

## Colors

Nguồn giá trị chạy trong app là [semantic.ts](src/theme/semantic.ts) và [primitives.ts](src/theme/primitives.ts). Hai tuỳ chọn nền sáng dùng chung màu nhận diện và màu trạng thái. Nền trắng giữ ưu tiên mà người học đã lưu.

| Vai trò | Sáng dịu | Tối | Dùng khi |
| --- | --- | --- | --- |
| `background` | `#F8FAFC` | `#0B1120` | Nền màn hình (Ocean Blue + Slate) |
| `surface` | `#FFFFFF` | `#131C31` | Nhóm cài đặt, danh mục, thanh điều khiển |
| `surfaceElevated` | `#FFFFFF` | `#1E293B` | Lớp nổi cần phân biệt với nền |
| `foreground` | `#0F172A` | `#F8FAFC` | Nội dung chính |
| `mutedForeground` | `#475569` | `#94A3B8` | Gợi ý, ngày giờ, nguồn dẫn |
| `primary` | `#2563EB` | `#60A5FA` | Hành động học chính, focus, lựa chọn |
| `primarySubtle` | `#EFF6FF` | `#172554` | Vùng câu mẫu và bề mặt được chọn |
| `accent` | `#B45309` | `#FBBF24` | Kim cương, phần thưởng và gói |
| `input` | `#64748B` | `#73849E` | Đường viền trường nhập |

Dùng `success` với phản hồi đúng hoặc đã hoàn thành, `warning` với tình trạng cần xem, `destructive` với lỗi hoặc thao tác có hậu quả, `info` với thông tin trung tính. Ghép màu với chữ, dấu chọn, cờ hoặc biểu tượng có tên. Dùng màu chữ tương ứng cho từng bề mặt. Ví dụ, `primarySubtleForeground` đi với `primarySubtle`. Ngưỡng kiểm tra là 4,5:1 cho chữ thường và 3:1 cho viền trường nhập hoặc dấu focus cần nhìn thấy.

## Typography

[foundation.json](src/theme/foundation.json) cấp bậc chữ cho NativeWind và [Text](src/components/ui/text.tsx). Dùng cỡ chữ hệ thống của người dùng. Để tiêu đề, đáp án và tên bộ từ xuống dòng khi dài.

| Vai trò | Cỡ / dòng | Ví dụ |
| --- | --- | --- |
| `display` | 30 / 38 | Tiêu đề màn, lời chào |
| `h1` | 26 / 34 | Bài mẫu, từ chính |
| `h2` | 22 / 30 | Nhóm nội dung |
| `h3` | 18 / 26 | Tựa mục, lựa chọn, câu hỏi |
| `body` | 16 / 24 | Đọc câu, mô tả, dữ liệu nhập |
| Nhãn nút | 14 / 21 | Nút thường |
| `caption` | 12 / 18 | Metadata và chú thích ngắn |

Dùng số có độ rộng bằng nhau qua `numeric` khi hiển thị thời lượng, điểm hoặc số lượng thay đổi. Giữ câu hỏi và đáp án ở mức đọc được trước khi thu nhỏ nhãn phụ.

## Layout

[Screen](src/components/ui/screen.tsx) quản lý safe area và chiều rộng. Với danh sách lớn, đặt FlatList trong Screen có `scroll={false}` để danh sách tự cuộn. Đặt safe area đáy ở một nơi, theo màn hoặc footer sở hữu vùng đó.

| Kích thước | Lề mỗi bên | Tổ chức |
| --- | --- | --- |
| Dưới 600 dp | 16 dp | Form, văn bản và bài một cột. Danh mục có tối đa ba cột khi mỗi ô đủ 148 dp. |
| Từ 600 dp | 24 dp | Giới hạn form xác thực và dialog 416 dp, khổ đọc và sheet 600 dp, màn thường 760 dp và danh mục 960 dp. |
| Khung nội dung tối thiểu 640 dp | Theo lề màn | [AdaptiveSplit](src/components/ui/adaptive-split.tsx) có thể bố trí nội dung chính và phụ theo tỉ lệ 3:2. |
| Hệ số chữ từ 1,3× | Theo lề màn | Danh mục và AdaptiveSplit về một cột. Thanh tab ưu tiên xuống dòng. |

Dùng bước 4 dp. Chừa 4–8 dp cho nhãn và giá trị cùng nhóm, 12–16 dp bên trong bề mặt nội dung và 16 dp giữa các phần trên điện thoại. Dùng 24 dp giữa hai cột. Màn cuộn tiêu chuẩn có khoảng đầu 12 dp và khoảng cuối 20 dp ngoài phần inset. Dùng `gap` cho nhịp của nhóm và margin khi phần tử cần vị trí riêng.

Trang chủ đặt biểu trưng Lyreo và ngữ cảnh học bên trái, avatar mở Hồ sơ ở bên phải. Dùng viền vàng cho tài khoản Plus. Avatar dùng ảnh tải lên hoặc ảnh đại diện có sẵn, rồi dùng chữ đầu của tên nếu thiếu ảnh. Đặt bài học trước cụm Chuỗi ngày, Kim cương và Cấp độ. Cụm chỉ số mở Tiến độ và chuyển sang từng hàng khi chữ lớn. [Bộ ảnh đại diện](../../packages/learner-avatars/SOURCE.md)

[Tóm tắt tiến độ](src/features/progress/progress-summary.tsx) dùng `Flame` cho chuỗi ngày, `Gem` cho kim cương và `Badge` cho cấp độ. Ngọn lửa dùng sắc trung tính khi chuỗi bằng 0. Mẫu trong **UI Kit → Điều hướng** dùng cùng component. Dành biến thể minh họa mốc chuỗi cho màn Tiến độ hoặc lúc người học vừa đạt mốc.

### Mẫu theo tác vụ

| Mẫu | Màn hiện có | Áp dụng tiếp |
| --- | --- | --- |
| Cửa vào một việc học | Trang chủ, Học tập. Một bài chính và khối phụ bên dưới hoặc cạnh bên. | Học tiếp theo lộ trình, lối vào bài mới và lịch sử ôn. Dùng `StudyLaunchCard` cùng dữ liệu thật. |
| Danh mục và tìm kiếm | Các bộ từ có ảnh dùng lưới, thanh tiến độ căn đáy mỗi hàng. Từ điển giữ ô tìm ở trên, kết quả FlatList bên dưới. | Thư viện bài, bộ sưu tập cá nhân, danh mục Grammar và TOEIC. Dùng hàng nếu người học cần đọc tên dài hoặc so sánh trạng thái. |
| Đọc chi tiết | Nghĩa từ, IPA, bài mẫu, Tiến độ và Thông báo theo thứ tự dọc. | Tổng quan bài, chi tiết thành tựu, lịch sử điểm và bài đọc TOEIC. Dùng khổ đọc và chia theo nội dung bằng heading. |
| Phiên làm bài | Flashcard và Đoán từ dùng `StudySessionHeader`, tiến độ và vùng làm bài; đăng ký, onboarding dùng khung hẹp có xử lý bàn phím. | Dictation, Shadowing, Grammar và TOEIC. Đặt tiến độ cạnh ngữ cảnh phiên. Chỉ ghim hành động cần bấm thường xuyên và kiểm tra khi bàn phím mở. |
| Hai vùng liên quan | Trang chủ và Học tập dùng bố cục chính–phụ co về một cột. | Đoạn văn và câu hỏi TOEIC, trình nghe và transcript. Giữ thứ tự đọc khi xếp dọc. Với bài dài, dùng sheet mở bảng câu hỏi hoặc điều khiển phát. |
| Nhóm cài đặt và sổ hoạt động | Hồ sơ, Cài đặt và Thông báo dùng nhóm hàng hoặc danh sách có vạch ngăn. | Chọn bộ sưu tập, chọn giọng, nhiệm vụ, nhật ký kim cương và lịch sử Tutor. Dùng Sheet cho chọn nhanh và màn riêng cho nội dung dài. |

Đối chiếu [backlog Mobile](../../docs/mobile/HANDOFF_AND_BACKLOG.md) cho quyền truy cập, điểm, thời hạn, phần thưởng và hành vi phiên. Component nhận nhãn, dữ liệu và callback từ tính năng.

## Elevation & Depth

Nội dung dùng bề mặt đặc và đường ngăn mảnh. Thanh tab đáy thiết kế dạng viên thuốc nổi bo tròn (`rounded-full`) gọn nhẹ với pill chọn bên trong từng tab và nhãn 1 dòng; trên Android dùng bề mặt `surface` đặc + `elevation` mượt 60/120fps, trên iOS dùng lớp blur nhẹ ổn định. Tab Thông báo ở cuối và hiện dấu chấm khi có tin chưa đọc. Phân cấp chuyển tab cấp 1 trong màn dùng `UnderlineTabs`, còn bộ lọc phụ/chế độ dùng `Chip` ngang để tránh lồng nhiều `SegmentedControl` thô.

## Shapes

Khung và thẻ chính dùng góc 16 dp. Nút thường dùng góc 12 dp. Dùng kích thước bo tròn toàn phần cho chip, trạng thái nhỏ và nút icon tròn. Nút thường và nút icon mặc định có vùng bấm 48 dp, nút lớn 56 dp. Nút gọn cần kiểm tra hit slop với vùng thực tế của cha và khoảng trống quanh nó.

## Components

Dùng Lucide qua [Icon](src/components/ui/icon.tsx) cho thao tác, trạng thái và điều hướng. Nét chuẩn 2. Cỡ chuẩn 16 cho icon kèm nhãn, 20 cho điều khiển và tab, 24 cho hành động lớn. Ảnh bìa và Lyrebird là nội dung minh hoạ. Icon đi cạnh chữ được ẩn với công nghệ hỗ trợ. Nút chỉ có icon cần tên truy cập và trạng thái phù hợp.

Các mẫu dùng chung ở [components/ui](src/components/ui) và [components/study](src/components/study). Trình phát, thu âm và kiểm soát quyền media nằm ở [media](src/media). Các tin nhắn rỗng, lỗi mạng, trạng thái đang tải, đang nộp hoặc khoá nội dung cần nhãn và hành động phù hợp với thao tác học.

Đặt nhãn cạnh tên hoặc dòng thông tin phụ, cho phép xuống dòng khi thiếu chỗ. [Nhãn học tập](src/components/study/study-badges.tsx) phân biệt từ loại, trình độ CEFR và độ khó của bài. [Nhãn gói](src/features/entitlement/plan-badge.tsx) thể hiện Free hoặc Plus. UI Kit có mẫu ở mục **Học tập**. Danh sách tìm kiếm gộp nhiều từ loại thành một dòng metadata.

Kho Từ vựng trình bày một cột ảnh bìa nhỏ trên điện thoại và dùng lưới khi màn đủ rộng. Bề mặt chàm dịu đánh dấu bộ đang học. Danh mục dùng nhãn cho bộ đã hoàn thành. Chi tiết bộ dùng thanh mảnh và tỉ lệ cạnh nhau, với câu mô tả đầy đủ cho trình đọc màn hình.

[Thẻ ghi hai mặt](src/components/study/flip-card.tsx) giữ cùng khung khi lật. Chạm từ, nghĩa hoặc ví dụ để đổi mặt. Trong phiên của bộ từ, nút Thẻ trước và Thẻ sau chuyển giữa các thẻ còn lại mà không ghi lượt ôn. Ảnh nằm ở mặt trước. Mặt sau hiện một nghĩa và một ví dụ, kèm tiếng Việt nếu có. Bốn nút đánh giá ghi lượt ôn. Nguồn và giấy phép Từ vựng nằm trong Hồ sơ cạnh Cài đặt.

## Do's and Don'ts

- Đặt nội dung chính và thao tác tiếp theo trước metadata. Giữ cùng thứ tự giữa giao diện, bàn phím và trình đọc màn hình.
- Dùng token màu, chữ và khoảng cách từ nguồn của Mobile. Giữ một ngôn ngữ icon giữa tab, màn học, cài đặt và thông báo.
- Kiểm tra bản sáng, tối, tiếng Việt có dấu, tên dài, bàn phím và phóng chữ. Kiểm tra vùng chạm/độ tương phản trên cả nền mặc định và nền có màu.
- Lấy tiến độ, điểm và quyền từ dữ liệu thật. Ghi rõ dữ liệu mẫu trong UI Kit. Dùng trạng thái lỗi riêng cho yêu cầu tải thất bại.

## Vocabulary Study & Mode-Switching Flow

Từ vựng dùng mô hình **1-chạm để vào học ngay** kết hợp **Sổ từ cá nhân 2 phòng**, ưu tiên giảm số bước trước khi học và giữ nháp tự động 24 giờ khi chuyển chế độ:

```mermaid
flowchart TD
    Hub["Tab Từ vựng (2 phòng)"] -->|"Phòng 1: Bộ từ chuẩn"| Catalog["Thư viện Bộ từ + Banner tiếp tục 24h"]
    Hub -->|"Phòng 2: Sổ từ của tôi"| Notebook["Bộ sưu tập cá nhân + Bộ đếm SRS đến hạn"]
    Notebook -->|"Ôn ngay (/due)"| DueSRS["Ôn SRS (4 nút đánh giá + hẹn ngày kế)"]
    Notebook -->|"Mở / Sửa / Chuyển bộ"| CollectionDetail["Chi tiết Bộ sưu tập + Tìm kiếm + Di chuyển thẻ"]
    Catalog --> PackUnit["Bộ từ / Bài học (Unit)"]
    PackUnit -->|"1 chạm: Học thẻ ngay"| Flashcards["Flashcards (autoStart -> Thẻ 1)"]
    PackUnit -->|"1 chạm: Luyện tập ngay"| Mixed["Luyện tập MIXED (autoStart -> Câu 1)"]
    PackUnit -->|"Chọn chế độ / Tùy chỉnh"| Practice["6 chế độ chuẩn / Đoán từ"]
    Flashcards <-->|"Pill trên Header: SwitchModeSheet"| Mixed
    Mixed <-->|"Pill trên Header: SwitchModeSheet (lưu nháp 24h)"| Practice
    Flashcards -->|"Nút Lưu (1 chạm)"| QuickSave["Lưu vào bộ Đã lưu + Toast kèm nút Đổi bộ"]
    QuickSave -->|"Chạm Đổi bộ / Đã lưu"| Picker["CollectionPickerSheet (Đa bộ + Tạo bộ mới)"]
```
