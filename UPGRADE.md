# Nâng cấp từ v1

Áp dụng cho schema gốc ở `d94bef5`. Với dự án đã thay đổi bảng `User` hoặc lịch sử migration, đối chiếu schema thực tế và thử trên bản sao trước. Dự án mới chỉ cần chạy `pnpm run db:migrate:deploy` khi bật Prisma.

## 1. Chuẩn bị

1. Sao lưu cơ sở dữ liệu, giữ bản ứng dụng cũ và thử khôi phục. Chừa thời gian dừng ghi vì migration khóa bảng `"User"`.
2. Kiểm tra xung đột sau khi chuẩn hóa email. Nếu có kết quả, xác minh chủ tài khoản và xử lý từng trường hợp trước khi nâng cấp. Migration tự dừng khi còn xung đột.

```sql
SELECT lower(btrim("email")) AS normalized, count(*)
FROM "User"
GROUP BY 1 HAVING count(*) > 1;
```

3. Cài Node.js 24, pnpm 10.34.4 rồi chạy `pnpm install --frozen-lockfile` ở từng thư mục. Prisma CLI dùng `DIRECT_URL` nếu có. API và worker dùng `DATABASE_URL`. Xác nhận cả hai trỏ đúng database.
4. Chuẩn bị khóa `JWT_ACCESS_SECRET` mới để loại access token cũ và đặt `ENCRYPTION_SECRET` độc lập. Bỏ `JWT_REFRESH_SECRET`. API mặc định chuyển sang cổng 3001. Chỉnh URL, CORS, proxy và các cờ tính năng ở cả hai ứng dụng.

## 2. Chuyển đổi

- Dừng các tiến trình v1 ghi dữ liệu. Từ `nestjs-starter`, chạy `pnpm exec prisma migrate status`, xem SQL của [migration v2](nestjs-starter/prisma/migrations/20261226000000_sessions/migration.sql), rồi chạy `pnpm run db:migrate:deploy` đúng một lần cho mỗi môi trường.
- Migration giữ nguyên ID chuỗi, mật khẩu bcrypt và email duy nhất. Email được chuẩn hóa. Giá trị email hoặc passwordHash có thể là null với guest hay OAuth. Kiểm tra các DTO và truy vấn tự viết có giả định hai trường luôn có giá trị.
- Triển khai API, worker nếu bật và web đã build lại. Người dùng đăng nhập lại. Web dùng cookie HttpOnly `refresh_token_v2` tại `/<prefix>/auth`. Cookie `refresh_token` cũ không còn được đọc. Mobile gửi `x-client-type: mobile` và truyền refresh token qua JSON.
- Kiểm tra `/health/ready`, đăng nhập bằng tài khoản cũ, so sánh ID, tải lại trang, đăng xuất và kiểm tra refresh bị từ chối. Kiểm tra lịch BullMQ nếu dùng.
- Web chuyển từ `middleware.ts` sang `proxy.ts`. Client trả `{ items, meta }` cho danh sách phân trang. IndexedDB mẫu dùng tên mới `NextjsStarterLocalV2`. Nếu ứng dụng cũ lưu dữ liệu offline chưa đồng bộ, cần xử lý trước khi đổi bản. Starter giữ nguyên database cũ trong trình duyệt.

## 3. Nếu cần quay lui

Chặn ghi và kiểm tra trạng thái migration. Nếu transaction thất bại, kiểm tra DB thực tế và xử lý bản ghi migration lỗi trước khi chạy lại. Nếu migration đã hoàn tất, khôi phục snapshot đã thử nghiệm cùng ứng dụng và cấu hình tương ứng. Đối soát dữ liệu phát sinh sau snapshot trước khi mở ghi. Bản v1 giả định mật khẩu và email luôn tồn tại nên việc chỉ đổi image có thể gây lỗi.
