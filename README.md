# NestJS + Next.js Starter v2.0.0-rc.1

Hai ứng dụng độc lập, mỗi ứng dụng có lockfile riêng. Dùng cả repo cho dự án full-stack hoặc chép riêng thư mục ứng dụng cần dùng, bao gồm các file ẩn. Phiên bản này dùng Node.js 24 và pnpm 10.34.4.

**Đang dùng v1?** Đọc [hướng dẫn nâng cấp](UPGRADE.md) trước khi chạy migration. Nếu bắt đầu từ đầu, cấu hình mặc định chạy được khi chưa có cơ sở dữ liệu.

## Chạy từ thư mục gốc

```sh
pnpm --dir nestjs-starter install --frozen-lockfile
pnpm --dir nextjs-starter install --frozen-lockfile
```

Sao chép `.env.example` thành `.env` trong từng ứng dụng nếu cần đổi giá trị. Chạy hai lệnh sau trong hai terminal.

```sh
pnpm --dir nestjs-starter run dev
pnpm --dir nextjs-starter run dev
```

Mở [Web tiếng Việt](http://localhost:3000/vi), [API](http://localhost:3001) hoặc [Swagger](http://localhost:3001/docs). Để trang chủ đọc thông tin API, đặt `NEXT_PUBLIC_API_URL=http://localhost:3001` ở web trước khi chạy.

## Chọn cấu hình

| Nhu cầu | Bật ở API | Bật ở web |
| --- | --- | --- |
| Web tĩnh hoặc API đơn giản | Giữ mặc định | Giữ mặc định |
| Đăng nhập email | Prisma, PostgreSQL, auth và khóa JWT | Auth và URL API |
| Nhiều replica | Thêm Redis dùng chung, cùng các khóa và cấu hình | Giữ nguyên |
| Công việc nền | Thêm BullMQ, chạy worker riêng | Giữ nguyên |
| File riêng tư | Thêm storage và bucket S3 đã tạo | Viết luồng nghiệp vụ qua API |

Xem [cấu hình API](nestjs-starter/docs/ENABLE_FEATURES.md), [cấu hình web](nextjs-starter/docs/ENABLE_FEATURES.md), [cấu trúc API](nestjs-starter/docs/ARCHITECTURE.md) và [cấu trúc web](nextjs-starter/docs/ARCHITECTURE.md). Các cờ tính năng điều khiển lúc chạy. Package vẫn bao gồm dependency của các module tùy chọn.

## Kiểm tra

```sh
pnpm --dir nestjs-starter run validate
pnpm --dir nextjs-starter exec playwright install chromium
pnpm --dir nextjs-starter run validate
```

Dùng **database, Redis và bucket riêng cho test**. Các bài kiểm thử tạo dữ liệu mẫu. Bộ test mặc định bỏ qua những chức năng chưa bật. [CI gốc](.github/workflows/ci.yml) có ba job kiểm tra cấu hình tối giản, đăng nhập qua API thật và ba image Docker với hai API dùng chung PostgreSQL và Redis. Các workflow trong từng thư mục dành cho trường hợp tách ứng dụng ra repo riêng. Web độc lập dùng mock cho các bài test đăng nhập.

## Trước khi triển khai

- Chọn ngân sách kết nối, cấu hình timeout ở ingress, rate limit và chính sách lưu dữ liệu phù hợp với dự án.
- Kiểm tra cookie trên tên miền thật, quản lý secret, sao lưu và diễn tập khôi phục.
- Kiểm thử tải trên hạ tầng mục tiêu và theo dõi độ trễ, số lỗi và độ dài hàng đợi. Bài kiểm tra hai replica chỉ xác nhận hành vi phối hợp.
