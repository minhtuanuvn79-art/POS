HỆ THỐNG WEB BÁN HÀNG F&B - CẤU TRÚC PHẲNG 1 THƯ MỤC (CHUẨN GITHUB)
====================================================================

1. CÁCH ĐẨY LÊN GITHUB (CHỈ 1 LẦN KÉO THẢ, KHÔNG CẦN TẠO THƯ MỤC CON):
   - Giải nén file zip này ra.
   - Vào kho GitHub -> chọn "Add file" -> "Upload files".
   - Chọn tất cả 18 file (Ctrl + A) -> kéo thả thẳng vào GitHub -> bấm Commit.
   - Bật GitHub Pages (Settings -> Pages -> Branch: main / root) là mở web dùng ngay.

2. KẾT NỐI TRỰC TIẾP MÁY-VỚI-MÁY (P2P 0Đ - KHÔNG CẦN THUÊ CSDL):
   - Trên Máy chính (thu ngân): vào mục "📡 Kết nối máy phụ" -> bấm "▶️ Bật phát kết nối".
   - Trên điện thoại nhân viên (Máy phụ): dùng camera quét mã QR trên Máy chính (hoặc mở link web rồi nhập mã 6 ký tự).
   - Phân quyền:
     * Máy phụ: CHỈ xem sơ đồ bàn, thời gian ngồi, danh sách món trong bàn và gửi order món về Máy chính.
     * Máy chính: Quản lí toàn bộ (thu tiền, trừ kho theo công thức, check lên món, báo cáo, kho hàng, cài đặt).

3. DANH SÁCH 18 FILE NẰM CHUNG 1 CẤP:
   - index.html    : Trang chính, liên kết trực tiếp tất cả CSS & JS cùng cấp
   - style.css     : Giao diện toàn trang (Máy chính & Máy phụ)
   - utils.js      : Tiện ích, tìm tiếng Việt không dấu, quy đổi đơn vị đo & tính thời gian ngồi
   - storage.js    : Lưu trữ localStorage (trống hoàn toàn khi mở lần đầu) + tự đồng bộ sang máy phụ
   - app.js        : Điều hướng trang, Modal, giữ sáng màn hình & nhận diện ?join=CODE cho Máy phụ
   - p2p.js        : Kết nối trực tiếp P2P (PeerJS 0đ) + Giao diện riêng cho Máy phụ chỉ order & xem bàn
   - tables.js     : Trang Thiết lập sơ đồ bàn & khu vực phục vụ
   - pos.js        : Trang Bán hàng (lướt ngang đổi nhóm), Sơ đồ bàn (check món & thời gian) & Báo cáo cuối ngày
   - dashboard.js  : Trang Quản lí tổng quan
   - invoices.js   : Trang Hóa đơn (xem chi tiết, nguyên liệu đã trừ, hủy & hoàn kho)
   - menu.js       : Trang Thực đơn, Công thức định lượng & Tính nháp nguyên liệu
   - inventory.js  : Trang Hàng hóa / Kho hàng
   - stockin.js    : Trang Nhập kho hàng loạt & lịch sử phiếu nhập
   - stocktake.js  : Trang Kiểm kho định kỳ & cân bằng kho
   - categories.js : Trang Danh mục phân nhóm Thực đơn & Hàng hóa
   - backup.js     : Trang Backup & Khôi phục Excel (.xlsx) đầy đủ dữ liệu
   - settings.js   : Trang Cài đặt cửa hàng, giữ sáng màn hình & mã VietQR
   - README.txt    : Hướng dẫn sử dụng
