# TPHAT ALPHA STORE – Gaming / ACC game

Shop demo bán tài khoản game với ví nội bộ. Không tích hợp thẻ cào hoặc ngân hàng ở phiên bản này.

## Chức năng
- Khách đăng ký/đăng nhập bằng email và mật khẩu.
- Mỗi tài khoản có số dư ví và lịch sử giao dịch riêng.
- Khách xem danh sách ACC; nếu ví không đủ tiền thì giao dịch mua bị từ chối ở database.
- Admin thêm ACC, giá, mô tả, ảnh và thông tin bàn giao; có nút chọn nhanh mức giá 9.000đ, 50.000đ và 199.000đ.
- Admin xem danh sách tài khoản đã đăng ký, cộng hoặc trừ tiền thủ công cho từng tài khoản.
- Mọi lần điều chỉnh ví được lưu vào `wallet_transactions`.
- Không có cổng nạp thẻ/ngân hàng trong phiên bản này.

## 1. Supabase
1. Tạo project Supabase.
2. Mở SQL Editor, chạy toàn bộ `supabase.sql`.
3. Trong Authentication settings, cấu hình Email theo nhu cầu. Nếu muốn bạn bè đăng ký và dùng ngay, có thể tắt xác nhận email; chỉ làm khi hiểu rủi ro và shop còn giới hạn người dùng.
4. Lấy Project URL, anon/publishable key và service_role/secret key.

## 2. Cấu hình frontend
Tạo `config.js` từ `config.example.js` nếu có, hoặc dùng nội dung:

```js
window.APP_CONFIG = {
  SUPABASE_URL: 'https://YOUR_PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR_SUPABASE_ANON_KEY'
};
```

Chỉ anon key được phép đặt trong frontend. Tuyệt đối không đưa service_role key vào `config.js`, HTML hoặc GitHub.

## 3. GitHub + Vercel
1. Đưa toàn bộ thư mục dự án lên GitHub.
2. Import repository vào Vercel.
3. Trong Environment Variables, thêm:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_KEY` (bí mật, chỉ ở server)
4. Deploy.

## 4. Tạo admin đầu tiên
1. Đăng ký tài khoản trên website bằng email của chủ shop.
2. Vào Supabase SQL Editor chạy câu lệnh, thay email của bạn:

```sql
update public.profiles set is_admin = true where email = 'email-cua-ban@example.com';
```

3. Đăng xuất rồi đăng nhập lại. Khu Quản trị sẽ hiện ra.

## 5. Cách vận hành
- Admin vào Quản trị > Thêm sản phẩm để tạo từng ACC. Mỗi dòng trong ô dữ liệu kho là một bộ thông tin bàn giao riêng, ví dụ `Tài khoản: ... | Mật khẩu: ...`.
- Admin vào Thành viên & quản lý ví, chọn email người mua, nhập số tiền rồi bấm Cộng tiền hoặc Trừ tiền.
- Khách đăng nhập sẽ thấy số dư trong ví. Ví dụ ACC giá 9.000đ, khách có 0đ thì không mua được. Khi admin cộng ít nhất 9.000đ, khách mới có thể mua.
- Không nhập ACC không thuộc quyền sở hữu/được phép bán. Chỉ gửi thông tin đăng nhập cho người mua sau khi giao dịch thành công.

## Lưu ý bảo mật
- Chỉ admin được gọi API điều chỉnh ví; server xác minh phiên đăng nhập và quyền admin trước khi ghi sổ.
- Không chia sẻ service_role key.
- Chỉ cộng tiền sau khi chủ shop xác nhận đã nhận thỏa thuận thanh toán riêng với người mua. Đây là ví nội bộ, chưa phải cổng thanh toán tự động.
- Bán/mua tài khoản có thể vi phạm điều khoản của một số nhà phát hành game. Chỉ giao dịch tài khoản có nguồn gốc hợp pháp và thông báo rõ điều kiện bảo hành.
