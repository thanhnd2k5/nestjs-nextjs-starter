# NestJS Starter v2

Node.js 24 và pnpm 10.34.4. Chạy trong thư mục này.

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

API mặc định tại http://localhost:3001. Cấu hình tối giản có `/`, `/health/live`, `/health/ready`, `/docs`, log Pino, validation, CORS và rate limit. Để bật thêm chức năng, sao chép `.env.example` thành `.env` và xem [cấu hình](docs/ENABLE_FEATURES.md).

`pnpm run validate` chạy lint, typecheck, Jest, E2E rồi build. Dùng môi trường test riêng khi bật hạ tầng. Các bài test có thể ghi dữ liệu. Dockerfile có ba target `api`, `worker` và `migrator`.

Đọc [kiến trúc](docs/ARCHITECTURE.md) và [checklist dự án](docs/NEW_PROJECT.md). Khi nâng từ v1, sao lưu và kiểm tra email trùng trước khi chuẩn hóa. Bản mới yêu cầu người dùng đăng nhập lại.
