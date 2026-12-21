# Docker topology

Lyreo cố ý tách **development infrastructure** khỏi **deployable compose baseline**.

## `compose.dev.yml`

Chỉ chạy dependency cần thiết:

- PostgreSQL cho business DB;
- Keycloak dùng database riêng trên cùng PostgreSQL server.

Core/FastAPI/Admin/Mobile chạy trên host để debugger/hot reload nhanh.

Start:

```bash
./scripts/init-dev-env.sh
docker compose --env-file infra/docker/.env -f compose.dev.yml up -d
```

The default host port is `5432`. If another PostgreSQL container already owns that port,
Docker may leave `lyreo-postgres` detached from `lyreo_default`, which makes Keycloak report
`UnknownHostException: postgres` and causes Core to stop during Flyway startup. Stop the other
database before starting Lyreo, or choose a free port in both local env files.

```bash
# Keep Lyreo on the standard port
docker stop <other-postgres-container>

# Or use an alternate host port without changing the container network
POSTGRES_PORT=55432
DATABASE_URL=jdbc:postgresql://localhost:55432/lyreo_dev
```

The second option requires setting `POSTGRES_PORT` in `infra/docker/.env` and the matching
`DATABASE_URL` in `apps/core-service/.env` before `make dev-infra` and `make core`.

Stop giữ volume:

```bash
docker compose --env-file infra/docker/.env -f compose.dev.yml down
```

Reset bài học thường dùng chỉ xem trước bằng `make db-reset`; xem [phạm vi và xác nhận](../../docs/DEVELOPMENT.md).

Xoá **toàn bộ volume**, gồm dữ liệu import và Keycloak (destructive):

```bash
make down-v CONFIRM=lyreo-volumes
```

Sau khi xóa toàn bộ volume, chạy `make setup` để tạo lại hạ tầng, tài khoản và dữ liệu mẫu.

## `compose.prod.yml` (name pending clarification)

Build/run:

- PostgreSQL;
- Keycloak;
- FastAPI AI Service;
- Spring Core Service;
- Admin Web static Nginx;
- edge Nginx.

Dùng để test full deployment topology hoặc self-host nhỏ. Tên `prod` chưa xác lập
production contract; xem [OQ-006](../../docs/requirements/open-questions.md#oq-006--production-versus-deploy-terminology). Không mặc định là HA production.

**Triển khai mới trên cùng Docker host:** cả hai tệp Compose mặc định dùng tên dự án
`lyreo` và volume `lyreo-postgres-data` cho cơ sở dữ liệu ứng dụng và Keycloak. Nếu dùng
chung dự án, thao tác xóa volume dev có thể làm mất cả dữ liệu triển khai. Dùng tên riêng
như `-p lyreo-deploy` trong hai ví dụ dưới và giữ tên đó cho mọi lệnh quản trị bản triển khai.

**Hệ thống đang chạy:** giữ nguyên tên dự án và xác minh volume đang dùng trước khi thao tác.
Đổi tên dự án không tự chuyển dữ liệu sang volume mới.

Trước chạy:

```bash
./scripts/init-dev-env.sh
# Sau đó thay toàn bộ placeholder bằng secret/URL production thật.
```

Starter command:

```bash
docker compose -p lyreo-deploy \
  --env-file infra/docker/.env \
  -f compose.prod.yml \
  up -d --build
```

Runtime env của Core/AI vẫn đọc từ file riêng của từng service qua `env_file` trong compose.

## `compose.gpu.yml`

Override AI service bằng GPU image:

```bash
docker compose -p lyreo-deploy \
  --env-file infra/docker/.env \
  -f compose.prod.yml \
  -f compose.gpu.yml \
  up -d --build
```

Yêu cầu NVIDIA Container Toolkit/GPU compatible. Không dùng override này cho CI/dev bình thường.

## Environment ownership

- `infra/docker/.env`: Compose/Postgres/Keycloak topology interpolation.
- `apps/core-service/.env`: Spring runtime secrets/config.
- `apps/ai-service/.env`: FastAPI/WhisperX runtime.
- frontend `.env`: public metadata only.

Không gom tất cả vào root `.env`.

## Why no Redis/Kafka containers?

MVP đã chia trách nhiệm:

- PostgreSQL: durable jobs/cancel/state;
- Caffeine: read cache;
- Bucket4j: inbound rate limit;
- Spring Modulith: internal domain events;
- HTTP: Core↔AI;
- R2: artifacts.

Thêm broker/cache distributed cần architecture decision dựa trên tải thật.
