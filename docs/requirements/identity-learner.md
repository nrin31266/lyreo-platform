# Yêu cầu Identity và Learner

See engineering security authority thuộc
[`AGENTS.md`](../../AGENTS.md). Chi tiết cấu hình realm/client: [`infra/keycloak/README.md`](../../infra/keycloak/README.md).

### FR-IDN-001 — Đăng nhập bắt buộc

Phase đầu không có Guest Mode. Learner đăng nhập bằng form native trên Mobile. Learner mới
đăng ký bằng email, mật khẩu và tên hiển thị, rồi vào onboarding ba bước khi Core cấp phiên.
Trên Mobile, email chuẩn hóa là username của tài khoản mới; tài khoản hiện có vẫn đăng nhập bằng email
hoặc username. Mobile tạo, làm mới và kết thúc phiên qua Core bằng
[API auth Mobile](../architecture/http-api-contract.md#mobile-native-authentication).

Core chuyển yêu cầu tới Keycloak qua confidential client. Keycloak quản identity, credential,
chính sách mật khẩu, token và role `ADMIN`/`LEARNER`; Core kiểm tra role và khóa tài khoản
trước khi trả token. Admin Web dùng OIDC Authorization Code + PKCE trực tiếp với Keycloak.

Learner Web dùng client công khai riêng, Authorization Code với PKCE S256 và biểu mẫu
đăng nhập hoặc đăng ký của Keycloak. Realm hiện tại dùng email làm username tự động. Trang đăng ký Web chỉ yêu cầu email, tên hiển thị, mật khẩu và xác nhận mật khẩu, trong khi Keycloak giữ toàn bộ validation. Nếu quản trị viên bật Google, Keycloak xử lý đăng nhập
Google và xác minh khi liên kết tài khoản hiện có. Không ghép người học bằng email ở client
hay Core. Cả hai cách dùng cùng định danh Keycloak, vai trò và chính sách khóa của Core.
Tài khoản chỉ dùng Google cần thiết lập mật khẩu Keycloak trước khi dùng form native Mobile.

Trình duyệt chỉ giữ token trong bộ nhớ của trang. Sau tải lại, tab có dấu phiên
khôi phục qua SSO, sau đó kiểm tra lại danh tính và hồ sơ ở Core. Đăng xuất hủy yêu cầu,
xóa dữ liệu phiên, báo cho các tab khác và kết thúc phiên ở Keycloak. Khi Core từ chối
quyền hoặc thiếu vai trò LEARNER, không hiển thị nội dung học. Chỉ quay lại đường dẫn nội bộ
hợp lệ sau đăng nhập và hoàn tất thiết lập. Các trang trợ giúp và hiển thị trên máy
mở được khi chưa đăng nhập.

### FR-IDN-002 — JIT app-user provisioning

Khi JWT hợp lệ lần đầu, Core map `sub` thành `app_user`; DB chỉ giữ product mapping
và snapshot cần thiết, không lưu password hoặc duplicate role không cần thiết.

### BR-IDN-001 — Authorization không dựa vào UI

Core kiểm tra role và resource ownership; client route/menu chỉ là presentation.
Dev bootstrap endpoint phải bị tắt ngoài development.

### FR-IDN-003 — Onboarding lần đầu

Sau đăng nhập, learner chưa hoàn tất thiết lập đi qua đúng ba bước:

1. **Mục tiêu học** — Giao tiếp, Công việc, TOEIC hoặc Chưa xác định.
2. **Trình độ hiện tại** — mô tả ngắn điều người học tự đánh giá mình làm được,
   từ A1 đến C2, hoặc Chưa chắc.
3. **Thời lượng mỗi ngày** — chọn 5, 10, 15 hoặc 20 phút, với 10 phút được
   gợi ý để xác nhận hoặc đổi. Đây là bước riêng. Web cũng hỗ trợ mốc 30, 60 phút và
   nhập 5–240 phút như Mobile. Với mục tiêu TOEIC, chọn điểm từ 10 đến 990 theo bước 5
   ngay trong bước mục tiêu.

Quay lại giữ lựa chọn trong phiên thiết lập. **Lưu và bắt đầu** gửi cả ba câu trả lời
và vào Home sau khi Core xác nhận đã lưu. Lỗi tải có hành động Thử lại. Lỗi lưu giữ
câu trả lời để gửi lại. Khi Core xác nhận đã hoàn tất, lần đăng nhập sau đi thẳng Home.
Core trả gợi ý chủ đề, độ khó và thời lượng để Mobile dùng khi kết nối luồng học.
Quyết định sản phẩm: [D-036](../DECISIONS.md#d-036--learner-profile-and-three-step-onboarding-2026-11-23).

### FR-IDN-004 — Persistent learner preferences

Cross-device preferences gồm accent, translation/IPA/note display, thought group,
highlighting, Dictation hints và playback defaults. Session-only state như speed/loop/expanded note
không persist trừ khi learner chọn lưu mặc định.

Trên Learner Web, thay đổi mặc định ghi lần lượt theo tài khoản. Chỉ báo đã lưu khi Core
xác nhận. Nếu mất kết nối, giữ bản đang chỉnh trong bộ nhớ của tab và cho phép thử lại hoặc
tải lại mặc định từ Core. Tùy chọn riêng của phiên có ưu tiên cao hơn mặc định, không gửi lên
máy chủ và mất khi tải lại hoặc đăng xuất. Đặt lại hiển thị bài học giữ giọng và tốc độ.
Trang gói và hạn mức dùng số liệu, lý do khóa và thời gian đặt lại từ Core. Không dùng kết
quả cũ sau khi tải lại bị từ chối quyền.

### BR-IDN-002 — Storage theo độ nhạy

Auth/session token dùng secret storage phù hợp; locale/theme và ordinary learning
preferences không dùng SecureStore. Precedence chi tiết: [Configuration](../CONFIGURATION.md).

### FR-IDN-005 — Learner Settings IA

Trên Mobile, Cá nhân có tùy chỉnh nhanh cho giao diện và ngôn ngữ trên thiết bị.
Cài đặt nhóm giọng phát âm và tốc độ phát mặc định, thao tác bộ nhớ và phiên bản
ứng dụng. Thay đổi giọng và tốc độ được lưu ngay. Nếu lưu thất bại, Mobile
khôi phục lựa chọn liên quan và báo lỗi. Xóa bộ nhớ đệm âm thanh và ảnh chỉ áp
dụng trên thiết bị hiện tại. Đặt lại mặc định hiển thị bài học đồng bộ qua tài
khoản và giữ giọng phát âm cùng tốc độ phát hiện tại. Cả hai thao tác có xác nhận.

Tùy chọn hiển thị chi tiết được chỉnh trong từng bài học và có thể lưu làm
mặc định theo FR-IDN-004. Xem MOB-07/08/09 trong [kế hoạch Mobile](../mobile/HANDOFF_AND_BACKLOG.md).

### FR-IDN-006 — Learner profile and Admin directory

Learner chỉnh tên hiển thị, mục tiêu, trình độ tự đánh giá, thời lượng mỗi ngày và
kỹ năng ưu tiên trong Hồ sơ học tập. Tên hiển thị và kỹ năng ưu tiên là tùy chọn.
Admin tra cứu learner đã truy cập API Learner, kể cả khi đang chờ hoàn tất onboarding.
Danh sách hỗ trợ tìm tên hoặc email và lọc trạng thái. Admin có thể sửa giúp tên
hiển thị và ảnh đại diện từ hồ sơ chi tiết. Learner tiếp tục tự quản lý các lựa chọn học.
Admin bấm bút cạnh tên để sửa tại chỗ hoặc bấm ảnh để mở hộp thoại đổi avatar.
Ảnh tải lên được căn và xem trước trong khung tròn trước khi lưu.
Ảnh đại diện mặc định dùng chữ viết tắt theo tên hoặc email. Learner và Admin có thể
chọn ảnh từ các nhóm Thú, Hoa, Nhân vật và Truyện tranh trong cùng một danh sách cuộn,
hoặc tải JPEG/PNG. Core giữ ảnh riêng tư, chỉ phục vụ cho
chủ hồ sơ và Admin.
Trong hồ sơ Admin, mỗi học viên có một gói Free hoặc Plus và lịch sử theo từng lần
chuyển gói. Admin chỉ có quyền xem mục tiêu điểm TOEIC L&R trong hồ sơ.

Admin có thể đặt lại mật khẩu cho tài khoản học viên với tùy chọn yêu cầu đổi
mật khẩu ở lần đăng nhập tiếp theo. Core chuyển dữ liệu mật khẩu sang Keycloak
trong yêu cầu đang xử lý. Nhật ký chỉ ghi người thực hiện, tài khoản, thao tác và thời điểm.

Admin có thể nhập lý do khi khóa hoặc mở khóa. Lý do được lưu trong nhật ký nếu có.
Core xác nhận tài khoản thuộc phạm vi quản lý với Keycloak trong mỗi yêu cầu khóa hoặc mở khóa.
Nếu không thể xác nhận, Core giữ nguyên trạng thái. Sau khi xác nhận, Core chặn các phiên đang dùng
trước khi đồng bộ khóa và đăng xuất với Keycloak. Nếu đồng bộ thất bại, tài khoản vẫn bị chặn
và Admin có thể thử lại. Sau khi mở khóa, học viên đăng nhập lại để lấy phiên mới.
Tài khoản có quyền Admin, service account và hồ sơ mẫu không có người dùng Keycloak
nằm ngoài phạm vi thao tác.
[Hợp đồng HTTP](../architecture/http-api-contract.md#learner-profile-onboarding-and-admin-directory).

## User Stories & Acceptance Criteria

<a id="us-idn-001--đăng-nhập-an-toàn"></a>
### US-IDN-001 — Đăng nhập an toàn

Là learner/admin, tôi muốn đăng nhập bằng tài khoản Keycloak để dùng đúng dữ liệu và quyền của mình.

#### AC-IDN-001 — Session hợp lệ

Given OIDC session hợp lệ, when app gọi Core, then JWT được xác thực, app-user được provision nếu
cần, và resource/role được kiểm tra phía server.

#### AC-IDN-002 — Session không hợp lệ

Given không có session hợp lệ, when mở app protected, then người dùng được đưa tới login/register;
không có guest progress tạm được tạo.

#### AC-IDN-007 — Đăng ký Mobile

Given email chưa đăng ký và mật khẩu hợp lệ, when learner gửi tên hiển thị, email và mật khẩu,
then Keycloak tạo tài khoản learner, Core xác thực và trả phiên, và Mobile mở onboarding.
Email trùng hoặc mật khẩu bị từ chối hiển thị lỗi tương ứng để learner sửa dữ liệu.

<a id="us-idn-002--onboarding-và-preferences"></a>
### US-IDN-002 — Onboarding và preferences

Là learner lần đầu, tôi muốn khai báo mục tiêu và cách hiển thị để nhận đường học ban đầu và trải
nghiệm phù hợp trên các thiết bị.

#### AC-IDN-003 — Onboarding result

Given learner hợp lệ, when gửi mục tiêu, trình độ và thời lượng hợp lệ, then Core lưu
hồ sơ và mốc hoàn tất, trả gợi ý khởi đầu theo quy tắc. Gửi lại trả hồ sơ đã lưu
và giữ chỉnh sửa cùng preferences.

#### AC-IDN-005 — Learner directory and profile edit

Given Core ghi nhận lượt truy cập Learner, when Admin tìm hoặc lọc danh sách,
then hồ sơ có trạng thái phù hợp với mốc hoàn tất. Chỉ learner sở hữu hồ sơ mới được
sửa dữ liệu học tập của mình sau onboarding. Lưu preferences trước onboarding vẫn giữ
trạng thái chưa hoàn tất.

#### AC-IDN-004 — Preference precedence

Given persistent preference và session override, when render practice, then session override áp dụng
cho phiên hiện tại; chỉ lựa chọn lưu mặc định mới cập nhật persistent preference.

### Voluntary support on Learner Web

The Help Center's Donate page is public. It shows an unconfigured state until an Admin
publishes a purpose and an approved public HTTPS destination. Admin can preview the
same address as a QR code and hide it again without deleting the draft. Both clients
render the code locally. The learner can enlarge it or copy the displayed address.
The platform does not initiate or confirm transfers, track donors, change plans,
adjust wallets or award benefits. See the [publication contract](../architecture/http-api-contract.md#donation-publication).
