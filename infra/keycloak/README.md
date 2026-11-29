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

## 4. Dev identities

Tra cứu tài khoản, mật khẩu mẫu và địa chỉ đăng nhập tại [Tài khoản development local](../../docs/ACCOUNT.md).

Dev user/password nằm trong `infra/keycloak/.env`, copy từ `.env.example` và gitignored.
Không dùng password mẫu ngoài local development.

## 5. Login model

Admin dùng **Authorization Code + PKCE** với public client. Learner dùng form Mobile,
gửi thông tin đăng nhập và đăng ký qua Core. Chỉ client confidential
`lyreo-core-service` bật `directAccessGrantsEnabled`. Realm bật `bruteForceProtected`,
`revokeRefreshToken` và đặt `refreshTokenMaxReuse=0`.

Learner mới lấy email chuẩn hóa làm username và nhập một tên hiển thị. Hồ sơ Keycloak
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
account ở mục 3. Trong Keycloak, giữ `registrationEmailAsUsername=false`,
`loginWithEmailAllowed=true`, `duplicateEmailsAllowed=false` và cấu hình họ là tùy chọn.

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

- Không expose `lyreo-core-service` secret sang Admin/Mobile.
- Không commit Keycloak admin password/service-account secret.
- Dev bootstrap endpoint chỉ tồn tại/hoạt động profile `dev`.
- Redirect URI production phải explicit và HTTPS.
- Realm role checks vẫn được enforce ở Core Service, không chỉ ẩn menu frontend.
- Backup Keycloak DB trước upgrade production.
