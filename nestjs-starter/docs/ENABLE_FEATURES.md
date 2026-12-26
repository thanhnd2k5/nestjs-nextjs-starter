# Cấu hình API

Đặt các giá trị sau trong `.env` nếu cần dùng email và mật khẩu tại máy cá nhân.

```dotenv
FEATURE_PRISMA=true
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/nestjs_starter
FEATURE_AUTH=true
JWT_ACCESS_SECRET=local-development-only-access-aaaaaaaa
ENCRYPTION_SECRET=local-development-only-encryption-bbbb
CORS_ORIGINS=http://localhost:3000
```

```sh
docker compose -p starter_local -f docker/docker-compose.yml --profile db up -d --wait
pnpm run db:migrate:deploy
pnpm run dev
```

Biến `DIRECT_URL` dùng cho Prisma CLI khi URL runtime đi qua pooler. Nếu port 5432 đã có dịch vụ, thay đổi mapping và URL tương ứng.

| Tính năng | Cấu hình bổ sung |
| --- | --- |
| Guest | `FEATURE_GUEST=true` cần auth. Mặc định 5 lần tạo guest mỗi phút trên mỗi IP |
| Google | `GOOGLE_CLIENT_IDS` chứa các client ID phân tách bằng dấu phẩy. Client gửi ID token. Tài khoản trùng email cần đăng nhập trước để liên kết |
| Redis | `FEATURE_REDIS=true` và `REDIS_URL=redis://localhost:6379`. Thêm `--profile redis` trước `up` ở lệnh trên |
| BullMQ | `FEATURE_BULLMQ=true` cần Redis. Khi có auth, worker đăng ký tác vụ dọn session hết hạn mỗi ngày lúc 03:00 UTC |
| S3 | `FEATURE_STORAGE=true`, `STORAGE_ENDPOINT`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY_ID` và `STORAGE_SECRET_ACCESS_KEY`. Cấu hình region theo nhà cung cấp, bật `STORAGE_FORCE_PATH_STYLE=true` nếu dùng MinIO. Bucket cần hỗ trợ HeadBucket, ghi, đọc metadata và xóa |

## Hợp đồng auth

- `POST /auth/register` và `POST /auth/login` nhận email, password. Đăng ký cần tối thiểu 8 ký tự, tối đa 72 byte UTF-8.
- `POST /auth/guest`, `POST /auth/google` dùng cho luồng tùy chọn. `POST /auth/link-google`, `GET /users/me` và `POST /auth/logout-all` yêu cầu Bearer access token.
- Web mặc định nhận refresh token qua cookie HttpOnly `refresh_token_v2`. `POST /auth/refresh` xoay phiên, `POST /auth/logout` thu hồi nhóm token của thiết bị. Mobile gửi `x-client-type: mobile` và truyền `refreshToken` trong body. Dùng cookie để refresh luôn trả token mới qua cookie.
- Access JWT mặc định 15 phút. Refresh hết hạn sau 7 ngày kể từ lần cấp gần nhất. Đăng xuất thu hồi quyền refresh. JWT đã phát hành có thể còn hiệu lực đến hết hạn. Với thao tác nhạy cảm cần kiểm tra trạng thái phiên hoặc quyền trực tiếp tại API.
- `API_PREFIX=api` chuyển auth sang `/api/auth` và giới hạn cookie theo đường dẫn đó. Health và Swagger giữ đường dẫn gốc.
- Redis cho phép gửi lại cùng token trong `REFRESH_TOKEN_GRACE_WINDOW_MS`, mặc định 5000 ms, khi phiên kế tiếp còn hoạt động. Dùng chung khóa mã hóa trên các replica. Không có Redis thì cửa sổ này bằng 0, hai tab refresh cùng lúc có thể bị yêu cầu đăng nhập lại.

## Chạy worker

Sau `pnpm run build`, đặt `APP_MODE=api` và chạy `pnpm run start:prod`. Trong tiến trình khác, đặt `APP_MODE=worker` và chạy `pnpm run start:worker`. Cấu hình `all` dành cho môi trường chạy chung. Khi không dùng worker, tự lên lịch xóa các bản ghi `auth_sessions` đã hết hạn.

## Kiểm thử

Dùng DB riêng và Redis DB riêng còn trống cho E2E, giữ prefix rỗng trong môi trường test. Bài kiểm tra prefix tự đặt giá trị. Hạn mức guest tồn tại trong Redis đến hết TTL. Bật storage với bucket test để chạy kiểm tra ghi, kiểm tra tồn tại rồi xóa file. Xem job `images` trong `.github/workflows/ci.yml` để chạy thử hai replica qua Docker Compose.
