# Checklist khi tạo dự án

- [ ] Sao chép thư mục gồm cả file ẩn vào repo mới. Đổi tên package, `APP_NAME`, version và tên database.
- [ ] Chọn module trong [hướng dẫn cấu hình](ENABLE_FEATURES.md). Các module nghiệp vụ có dữ liệu riêng tư phải yêu cầu auth khi khởi động. Cờ auth mặc định tắt.
- [ ] Tách secret cho từng môi trường. Đặt `NODE_ENV=production` và sinh riêng `ENCRYPTION_SECRET`, `JWT_ACCESS_SECRET` bằng nguồn ngẫu nhiên đủ mạnh. Không dùng khóa trong ví dụ. Tắt Swagger công khai.
- [ ] Chỉ thêm origin web được phép. Kiểm tra HTTPS và cookie SameSite. Mặc định production dùng strict. Rà soát CSRF khi cho phép cookie khác site. Chỉ đặt `TRUST_PROXY` theo đúng số proxy đáng tin cậy.
- [ ] Tính tổng kết nối PostgreSQL theo `DATABASE_POOL_MAX × (số API + số worker)`, chừa dự phòng cho migration, triển khai cuốn chiếu và vận hành. Dùng Redis độc lập giữa dự án hoặc môi trường vì key và tên queue có thể trùng.
- [ ] Thêm model và tạo migration bằng `pnpm run db:migrate` ở máy phát triển. Kiểm thử từ DB trống và bản sao dữ liệu. Chạy `pnpm run db:migrate:deploy` một lần trong đợt triển khai.
- [ ] Chạy `pnpm run validate`, kiểm tra readiness, giới hạn tải, dashboard lỗi và cảnh báo. Xác định thời gian lưu IP, user agent, dữ liệu guest và file. Lập lịch dọn phiên nếu tắt BullMQ.
- [ ] Kiểm tra lại `pnpm audit --prod` và rà soát các override trong package.json khi nâng lockfile.
