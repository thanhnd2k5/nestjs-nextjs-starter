# Next.js Starter v2

Node.js 24 và pnpm 10.34.4. Chạy trong thư mục này.

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Mở http://localhost:3000/vi hoặc http://localhost:3000/en. Web có thể chạy riêng. Sao chép `.env.example` thành `.env.local` để dùng API ở cổng 3001. Bật auth trên cả hai ứng dụng để dùng trang đăng nhập và đăng ký.

```sh
pnpm exec playwright install chromium
pnpm run validate
```

Lệnh validate chạy lint, typecheck, Vitest, build và Chromium. Xem [cấu hình](docs/ENABLE_FEATURES.md), [kiến trúc](docs/ARCHITECTURE.md) và [checklist](docs/NEW_PROJECT.md).
