/* ==========================================================================
   SETTINGS.JS - TRANG CÀI ĐẶT CỬA HÀNG & VIETQR
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.settings = (function () {
  function saveSettings() {
    const rawCats = document.getElementById("set-categories").value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const rawInvGroups = document.getElementById("set-invGroups").value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const currentSettings = Store.getSettings();
    const updated = {
      ...currentSettings,
      storeName: document.getElementById("set-storeName").value.trim() || "Quán Ăn & Nước Uống",
      phone: document.getElementById("set-phone").value.trim(),
      address: document.getElementById("set-address").value.trim(),
      defaultShiftFloat: Number(document.getElementById("set-shiftFloat").value) || 0,
      defaultShippingFee: Number(document.getElementById("set-shippingFee").value) || 0,
      bankId: document.getElementById("set-bankId").value.trim(),
      bankAccount: document.getElementById("set-bankAccount").value.trim(),
      bankOwner: document.getElementById("set-bankOwner").value.trim(),
      keepScreenAwake: document.getElementById("set-keepAwake") ? document.getElementById("set-keepAwake").checked : true,
      categories: rawCats.length ? rawCats : Store.DEFAULT_SETTINGS.categories,
      inventoryGroups: rawInvGroups.length ? rawInvGroups : Store.DEFAULT_SETTINGS.inventoryGroups
    };

    Store.saveSettings(updated);
    Utils.toast("Đã lưu cài đặt cửa hàng!", "success");
    render();
  }

  function resetAllData() {
    const ok1 = confirm("CẢNH BÁO: Thao tác này sẽ xóa toàn bộ Thực đơn, Kho hàng, Hóa đơn và Cài đặt trên trình duyệt này. Bạn đã backup Excel chưa?");
    if (!ok1) return;
    const text = prompt("Nhập chữ XOA để xác nhận xóa sạch toàn bộ dữ liệu:");
    if (text !== "XOA") {
      Utils.toast("Đã hủy thao tác xóa dữ liệu", "default");
      return;
    }
    Store.clearAllData();
    App.applySettingsUI();
    App.updateLowStockBadge();
    Utils.toast("Đã đặt lại hệ thống về trạng thái trống ban đầu", "warning");
    render();
  }

  function render() {
    const s = Store.getSettings();
    const usageKB = Store.getStorageUsageKB();

    document.getElementById("main-content").innerHTML = `
      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="card-header"><div class="card-title">🏪 Thông tin cửa hàng & Danh mục</div></div>
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label">Tên cửa hàng</label>
              <input id="set-storeName" class="input" value="${Utils.escapeHtml(s.storeName)}" />
            </div>
            <div class="form-group">
              <label class="form-label">Số điện thoại</label>
              <input id="set-phone" class="input" value="${Utils.escapeHtml(s.phone)}" placeholder="09xx..." />
            </div>
            <div class="form-group">
              <label class="form-label">Địa chỉ quán</label>
              <input id="set-address" class="input" value="${Utils.escapeHtml(s.address)}" placeholder="Số nhà, đường, phường..." />
            </div>
            <div class="form-group full">
              <label class="form-label">Danh mục thực đơn (ngăn cách bằng dấu phẩy) <a href="javascript:void(0)" style="font-weight:500;color:var(--primary);margin-left:6px;" onclick="App.navigate('categories')">Mở trang Danh mục →</a></label>
              <input id="set-categories" class="input" value="${Utils.escapeHtml((s.categories || []).join(", "))}" />
            </div>
            <div class="form-group full">
              <label class="form-label">Nhóm hàng hóa trong kho (ngăn cách bằng dấu phẩy)</label>
              <input id="set-invGroups" class="input" value="${Utils.escapeHtml((s.inventoryGroups || []).join(", "))}" />
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">🏦 Vận hành & Mã VietQR chuyển khoản</div></div>
          <div class="form-grid">
            <div class="form-group full" style="background:var(--primary-soft);padding:10px 12px;border-radius:8px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
                <input id="set-keepAwake" type="checkbox" ${s.keepScreenAwake !== false ? "checked" : ""} />
                ☀️ Luôn giữ sáng màn hình khi mở trang bán hàng
              </label>
              <div class="form-hint" style="margin-top:2px;">Ngăn điện thoại/máy tính bảng tự tắt màn hình trong lúc bán hàng. Bạn cũng có thể bật/tắt nhanh trên thanh trên cùng.</div>
            </div>
            <div class="form-group">
              <label class="form-label">Tiền quỹ đầu ca mặc định (đ)</label>
              <input id="set-shiftFloat" type="number" min="0" step="1000" class="input" value="${s.defaultShiftFloat || 0}" />
              <div class="form-hint">Dùng để đối soát két trong Báo cáo cuối ngày</div>
            </div>
            <div class="form-group">
              <label class="form-label">Phí giao hàng mặc định (đ)</label>
              <input id="set-shippingFee" type="number" min="0" step="1000" class="input" value="${s.defaultShippingFee || 0}" />
            </div>
            <div class="form-group">
              <label class="form-label">Mã ngân hàng (VietQR)</label>
              <input id="set-bankId" class="input" value="${Utils.escapeHtml(s.bankId)}" placeholder="VD: TCB, VCB, MB, ACB, BIDV..." />
            </div>
            <div class="form-group">
              <label class="form-label">Số tài khoản</label>
              <input id="set-bankAccount" class="input" value="${Utils.escapeHtml(s.bankAccount)}" placeholder="Nhập số tài khoản..." />
            </div>
            <div class="form-group full">
              <label class="form-label">Tên chủ tài khoản (không dấu)</label>
              <input id="set-bankOwner" class="input" value="${Utils.escapeHtml(s.bankOwner)}" placeholder="VD: NGUYEN VAN A" />
              <div class="form-hint">Khi điền đủ thông tin ngân hàng, trang Bán hàng sẽ tự sinh mã QR đúng số tiền đơn.</div>
            </div>
          </div>
        </div>
      </div>

      <div class="toolbar" style="margin-bottom:20px;">
        <button class="btn btn-primary btn-lg" onclick="AppPages.settings.saveSettings()">💾 Lưu toàn bộ cài đặt</button>
      </div>

      <div class="card" style="border-color:#fecaca;">
        <div class="card-header">
          <div class="card-title text-danger">⚠️ Quản lí bộ nhớ trình duyệt</div>
          <span class="badge badge-neutral">Đang sử dụng: ${usageKB} KB</span>
        </div>
        <p class="text-muted" style="margin-bottom:12px;">
          Toàn bộ dữ liệu được lưu cục bộ trên trình duyệt máy này (<code>localStorage</code>). Bạn nên định kỳ vào trang <strong>Backup Excel</strong> để tải bản sao lưu về máy tính.
        </p>
        <div class="toolbar-group">
          <button class="btn btn-outline" onclick="App.navigate('backup')">📥 Đi tới trang Backup Excel</button>
          <button class="btn btn-danger" onclick="AppPages.settings.resetAllData()">🗑️ Xóa sạch toàn bộ dữ liệu</button>
        </div>
      </div>
    `;
  }

  return {
    title: "Cài đặt hệ thống",
    subtitle: "Thông tin quán, danh mục món & mã QR chuyển khoản",
    render,
    saveSettings,
    resetAllData
  };
})();
