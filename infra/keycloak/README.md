# Keycloak bootstrap cho Lyreo

Keycloak là **Identity Provider/OIDC server** của Lyreo và quản lý mật khẩu, role, token.
Local Keycloak lưu user và cấu hình đã bootstrap trong PostgreSQL.

## 1. Realm/client chuẩn

| Thành phần | Giá trị | Loại |
|---|---|---|
| Realm | `lyreo` | — |
| Learner role | `LEARNER` | realm role |
| Admin role | `ADMIN` | realm role |
| Admin Web | `lyreo-admin-web` | public client + Authorization Code + PKCE |
| Learner Web | `lyreo-learner-web` | public client + Authorization Code + PKCE S256 bắt buộc |
| Mobile | `lyreo-mobile` | public client + Authorization Code + PKCE dành cho luồng trình duyệt tương lai |
| Core Service | `lyreo-core-service` | confidential client + service account + Direct Access Grants |

`infra/keycloak/import/lyreo-realm.json` chứa topology để developer không click cấu hình thủ công.
Confidential Core secret thật được áp lại bởi `bootstrap-keycloak.sh`; không tin placeholder realm JSON như production secret.

## 2. Local DB topology

`compose.dev.yml` dùng cùng một PostgreSQL server nhưng hai database độc lập:

```text
lyreo_dev       business data
lyreo_keycloak  Keycloak persistence
```

`infra/postgres/init/01-create-keycloak-db.sh` chỉ chạy khi PostgreSQL volume được initialize lần đầu.
Nếu đã có volume cũ trước khi script tồn tại, recreate local volume hoặc tạo DB thủ công.

## 3. Local setup

```bash
make setup
```

`init-dev-env.sh` đồng bộ:

- confidential `lyreo-core-service` client secret giữa Docker, Keycloak bootstrap và Core;
- Core dev bootstrap token.

Core dùng `KEYCLOAK_ADMIN_CLIENT_SECRET` và `KEYCLOAK_ADMIN_REALM_URL` để quản lý
tài khoản học viên và phục vụ auth Mobile. Cần thiết lập secret trước khi thử auth.
Bootstrap local cấp `manage-users` cho service account trong realm `lyreo`. Với production,
cấu hình quyền trong realm triển khai và giữ secret ở Core. Giới hạn quyền theo người dùng
khi chính sách Keycloak của môi trường hỗ trợ. Core kiểm tra vai trò đích trước từng thao tác.

Bước Keycloak trong `make setup`:

1. đợi Keycloak ready;
2. login bằng bootstrap admin;
3. tạo hoặc kiểm tra `ADMIN`, `LEARNER` và thêm `LEARNER` vào role mặc định;
4. đồng bộ `LYREO_CORE_CLIENT_SECRET`, Direct Access Grants của Core và chính sách realm;
5. seed tài khoản `admin` và `learner`, đồng thời mirror subject/email vào `app_user` nếu Core đang chạy với profile `dev`;
6. tạo ba tài khoản learner demo và seed hồ sơ liên kết vào database cấu hình trong Core.

Realm đã tồn tại được cập nhật tại chỗ. Để chỉ đồng bộ Keycloak, chạy
`bash infra/keycloak/scripts/bootstrap-keycloak.sh` từ repo root với các biến môi trường
dev Keycloak đã export.

Với realm local đã có role mặc định `LEARNER` và cho phép tự đăng ký, có thể chỉ tạo hoặc
đồng bộ client Learner Web mà không cập nhật tài khoản, cấu hình realm hay client khác:

```bash
(
  set -a
  source infra/keycloak/.env
  set +a
  bash infra/keycloak/scripts/bootstrap-keycloak.sh --learner-web-only
)
```

Lệnh này áp dụng cấu hình client local từ file import. Khi chạy đầy đủ, bootstrap còn bật
`registrationAllowed` cho realm development và đồng bộ các thiết lập ở trên.

## 4. Dev identities

Tra cứu tài khoản, mật khẩu mẫu và địa chỉ đăng nhập tại [Tài khoản development local](../../docs/ACCOUNT.md).

Dev user/password nằm trong `infra/keycloak/.env`, copy từ `.env.example` và gitignored.
Không dùng password mẫu ngoài local development.

## 5. Login model

Admin Web và Learner Web dùng **Authorization Code + PKCE** với hai public client riêng.
Learner Web mở trang đăng nhập hoặc đăng ký của Keycloak tại issuer local
`http://localhost:8081/realms/lyreo`. Client chỉ cho phép các URL sau:

| Origin | Redirect URI | Post logout redirect URI |
|---|---|---|
| `http://localhost:5174` | `http://localhost:5174/auth/callback` | `http://localhost:5174/auth/logout` |
| `http://localhost:4174` | `http://localhost:4174/auth/callback` | `http://localhost:4174/auth/logout` |

Mapper `core-audience` thêm `lyreo-core-service` vào `aud` của access token. ID token dành
cho client. Đăng ký trên Web dùng trang Keycloak được theme Lyreo và giữ một biểu mẫu credential duy nhất. Email là username tự động, người học chỉ nhập email, tên hiển thị, mật khẩu và xác nhận mật khẩu. Username và họ bị ẩn khỏi ngữ cảnh đăng ký. Client Web vẫn dùng Authorization Code + PKCE. Người dùng mới nhận role mặc định `LEARNER`.

Trên Mobile, người học dùng form native,
gửi thông tin đăng nhập và đăng ký qua Core. Chỉ client confidential
`lyreo-core-service` bật `directAccessGrantsEnabled`. Realm bật `bruteForceProtected`,
`revokeRefreshToken` và đặt `refreshTokenMaxReuse=0`.

Khi đăng ký trên Mobile, learner mới lấy email chuẩn hóa làm username và nhập một tên hiển thị. Hồ sơ Keycloak
chấp nhận họ để trống. Realm tiếp tục cho phép đăng nhập bằng email hoặc username, kể cả
tài khoản seed có hai giá trị khác nhau. Xem [hợp đồng Mobile auth](../../docs/architecture/http-api-contract.md#mobile-native-authentication).

Với mật khẩu tạm thời do Admin cấp, learner mở `<issuer-uri>/account/` trong trình duyệt,
đăng nhập và đổi mật khẩu tại Keycloak trước khi dùng form Mobile.

Core validates JWT bằng:

```text
KEYCLOAK_ISSUER_URI
KEYCLOAK_JWK_SET_URI
```

Tách hai URL giúp production reverse-proxy deployment giữ issuer public nhưng fetch JWK qua internal Docker network.

### Google qua Keycloak (tùy chọn)

Keycloak làm trung gian đăng nhập Google. Nút **Google** xuất hiện trên trang đăng nhập
chung của realm, kể cả khi mở từ Admin Web. Google không cấp quyền Admin trong Lyreo.
Luồng mặc định `first broker login` yêu cầu xác nhận và xác minh quyền sở hữu tài khoản
hiện có trước khi liên kết. Giữ `trustEmail=false` và `storeToken=false`. Không tự động
liên kết theo email hay lưu token Google.

1. Theo [hướng dẫn Keycloak](https://www.keycloak.org/docs/latest/server_admin/#_google),
   cấu hình màn hình đồng ý OAuth và tạo OAuth Client ID loại **Web application** trong
   Google Cloud. Khi ứng dụng ở chế độ Testing, thêm tài khoản được phép thử.
2. Đặt **Authorized redirect URIs** trong Google Cloud là
   `http://localhost:8081/realms/lyreo/broker/google/endpoint` cho môi trường local.
   Khi triển khai, dùng `<issuer-public>/broker/google/endpoint` với HTTPS, khớp chính xác
   giá trị trong **Identity providers → Google** của realm. Hai URL `/auth/callback` ở
   bảng trên chỉ dành cho chặng từ Keycloak về Learner Web.
3. Điền `KEYCLOAK_GOOGLE_CLIENT_ID` và `KEYCLOAK_GOOGLE_CLIENT_SECRET` trong
   `infra/keycloak/.env` trên máy chạy bootstrap local. Giữ file riêng tư, tránh bật
   shell tracing, không đưa giá trị vào Git, client, file import, lệnh CLI hoặc log.
4. Khi Keycloak đang chạy, từ thư mục gốc chạy lệnh sau để chỉ cập nhật provider Google.

```bash
(
  set +x
  set -a
  source infra/keycloak/.env
  set +a
  bash infra/keycloak/scripts/bootstrap-keycloak.sh --google-only
)
```

Bootstrap đầy đủ cũng áp dụng hai biến này. Nếu thiếu một giá trị, lệnh dừng trước khi
ghi cấu hình. Nếu để trống cả hai, provider đã cài giữ nguyên. Muốn tắt Google, tắt
provider trong Keycloak và bỏ cả hai giá trị khỏi môi trường bootstrap. Phạm vi OAuth
là `openid profile email`. Sau khi đổi secret ở Google, cập nhật secret trên máy chủ và
chạy lại bước 4.

Để kiểm tra trên container tạm với thông tin giả, chuẩn bị sẵn image
`quay.io/keycloak/keycloak:26.7.3` và chạy `python3 infra/keycloak/tests/google_broker.py`.
Bài kiểm thử chỉ gửi HTTP tới loopback, kiểm tra nút Google và phản hồi chuyển hướng,
rồi dừng trước khi truy cập Google. Việc đăng nhập thực tế cần OAuth client hợp lệ.

## 6. Production/self-host path

`compose.prod.yml` starter expose Keycloak dưới `/auth` qua edge Nginx:

```text
http(s)://<public-host>/auth
```

Keycloak container dùng:

```text
KC_HTTP_RELATIVE_PATH=/auth
KC_PROXY_HEADERS=xforwarded
KC_HOSTNAME=<public-origin>/auth
```

Core expected issuer lấy từ:

```text
KEYCLOAK_PUBLIC_URL=<public-origin>/auth
```

và JWK fetch nội bộ:

```text
http://keycloak:8080/auth/realms/lyreo/protocol/openid-connect/certs
```

Production dùng public HTTPS URL thực và đặt `KC_HOSTNAME` cùng URL với
`KEYCLOAK_PUBLIC_URL`. Token cấp từ kết nối nội bộ Core vẫn mang issuer public.
Khi bật auth Mobile trên realm hiện có, đồng bộ các chính sách ở mục 5 và quyền service
account ở mục 3. Trong Keycloak, giữ `registrationEmailAsUsername=true`, `loginWithEmailAllowed=true`, `duplicateEmailsAllowed=false`. Hồ sơ đăng ký yêu cầu email và tên hiển thị (`firstName`), còn username được Keycloak suy ra từ email và họ chỉ dành cho quản trị viên.

## 7. User provisioning vào Lyreo DB

Keycloak là source of truth identity/role.

Lyreo DB chỉ giữ:

```text
app_user.id
app_user.keycloak_subject
app_user.email_snapshot
```

Production user được JIT-provision khi JWT hợp lệ lần đầu. Không copy password sang PostgreSQL.

## 8. Security rules

- Không expose `lyreo-core-service` secret sang Admin Web, Learner Web hoặc Mobile.
- Không commit Keycloak admin password/service-account secret.
- Dev bootstrap endpoint chỉ tồn tại/hoạt động profile `dev`.
- Redirect URI production phải explicit và HTTPS.
- Realm role checks vẫn được enforce ở Core Service, không chỉ ẩn menu frontend.
- Backup Keycloak DB trước upgrade production.
