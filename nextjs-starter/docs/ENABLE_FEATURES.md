# Cấu hình web

## Kết nối NestJS

```dotenv
FEATURE_AUTH=true
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_DEFAULT_LOCALE=vi
```

Ở API, bật auth và Prisma, đặt khóa JWT và cho phép `CORS_ORIGINS=http://localhost:3000`. Dùng cùng hostname khi thử tại máy cá nhân. Nếu API dùng prefix, đưa cả prefix vào URL. Khởi động lại dev server hoặc build lại sau khi đổi cấu hình public.

- Đăng ký tại `/vi/auth/register`, đăng nhập tại `/vi/auth/login` và xem `/vi/dashboard`.
- Mẫu UI tích hợp email và mật khẩu. Nếu dùng guest hoặc Google, bổ sung giao diện và cấu hình SDK riêng.
- Dùng `FEATURE_API_PROXY=true` và `API_PROXY_TARGET=http://localhost:3001` để gọi qua `/api` trong chế độ dev. Kiểm tra allowlist trong `common/constants/proxy.ts` khi thêm route. Tắt proxy dev trước khi build production.
- `FEATURE_OFFLINE=true` mở IndexedDB mẫu với hai bảng `pendingMutations` và `cachedResources`. Dự án tự định nghĩa cách đồng bộ, phân vùng theo tài khoản và xóa dữ liệu khi đăng xuất. Không lưu token tại đây.

## Chạy kiểm thử

Playwright đọc biến môi trường của tiến trình. Đặt `FEATURE_AUTH=true` và `NEXT_PUBLIC_API_URL` trong shell chạy `pnpm run validate` để bật nhóm kịch bản auth mô phỏng. Để kiểm tra qua API thật, cần thêm `E2E_REAL_API=true`, bản build NestJS ở thư mục ngang cấp, các biến kết nối test của API và DB đã migrate. Dùng API không prefix, URL localhost có port và để trống hai cổng 3001, 3002 theo cấu hình mẫu. Playwright sẽ tự khởi động hai server.
