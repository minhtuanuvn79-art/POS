/* ==========================================================================
   BACKUP.JS - TRANG BACKUP & KHÔI PHỤC DỮ LIỆU BẰNG FILE EXCEL (.XLSX)
   Bao gồm: Thực đơn (ThucDon), Kho hàng (KhoHang), Hóa đơn (HoaDon)
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.backup = (function () {
  const state = {
    importPreview: null // { fileName, menu: [], inventory: [], invoices: [] }
  };

  function ensureXlsxLoaded() {
    if (typeof XLSX === "undefined") {
      Utils.toast("Không tìm thấy thư viện SheetJS (XLSX). Hãy đảm bảo máy có kết nối mạng khi mở trang.", "error");
      return false;
    }
    return true;
  }

  function buildMenuRows() {
    const invMap = new Map(Store.getInventory().map((i) => [i.id, i]));
    return Store.getMenu().map((m) => ({
      ID: m.id || "",
      MaMon: m.code || "",
      TenMon: m.name || "",
      DanhMuc: m.category || "",
      GiaBan: Number(m.price) || 0,
      GiaVon: Number(m.cost) || 0,
      TrangThai: m.available === false ? "Hết món" : "Đang bán",
      MoTa: m.desc || "",
      CongThucTomTat: (m.recipe || []).map((r) => {
        const inv = invMap.get(r.invId);
        return `${inv ? inv.name : r.invId}: ${r.qty} ${r.unit}`;
      }).join("; "),
      CongThucJSON: JSON.stringify(m.recipe || []),
      HinhAnh: (m.image && m.image.length < 30000) ? m.image : ""
    }));
  }

  function buildRecipeDetailRows() {
    const invMap = new Map(Store.getInventory().map((i) => [i.id, i]));
    const rows = [];
    Store.getMenu().forEach((m) => {
      (m.recipe || []).forEach((r) => {
        const inv = invMap.get(r.invId);
        const invUnit = inv ? inv.unit : "";
        const conv = inv ? Utils.convertUnit(r.qty, r.unit || invUnit, invUnit) : { value: r.qty };
        rows.push({
          MaMon: m.code || "",
          TenMon: m.name || "",
          MaHangKho: inv ? inv.code : "",
          TenNguyenLieu: inv ? inv.name : r.invId,
          DinhLuong: Number(r.qty) || 0,
          DonViDo: r.unit || invUnit,
          QuyDoiTruKho: conv.value,
          DonViKho: invUnit
        });
      });
    });
    return rows;
  }

  function buildInventoryRows() {
    return Store.getInventory().map((it) => ({
      ID: it.id || "",
      MaHang: it.code || "",
      TenHang: it.name || "",
      NhomHang: it.group || "",
      DonVi: it.unit || "",
      TonKho: Number(it.qty) || 0,
      TonToiThieu: Number(it.minQty) || 0,
      GiaNhap: Number(it.importPrice) || 0,
      HanSuDung: it.expiryDate || "",
      GhiChu: it.note || ""
    }));
  }

  function buildInvoiceRows() {
    return Store.getInvoices().map((inv) => ({
      ID: inv.id || "",
      MaHoaDon: inv.code || "",
      ThoiGian: inv.createdAt || "",
      Ngay: inv.dateKey || "",
      TrangThai: inv.status || "Hoàn thành",
      HinhThuc: inv.orderType || "",
      ThanhToan: inv.paymentMethod || "",
      TamTinh: Number(inv.subtotal) || 0,
      GiamGia: Number(inv.discount) || 0,
      PhiGiao: Number(inv.shippingFee) || 0,
      TongTien: Number(inv.total) || 0,
      TongGiaVon: Number(inv.totalCost) || 0,
      KhachDua: Number(inv.cashReceived) || 0,
      TienThoi: Number(inv.change) || 0,
      GhiChuKhach: inv.customerNote || "",
      LyDoHuy: inv.cancelReason || "",
      TomTatMon: (inv.items || []).map((x) => `${x.name} x${x.qty}`).join("; "),
      ChiTietJSON: JSON.stringify(inv.items || [])
    }));
  }

  function buildInvoiceDetailRows() {
    const rows = [];
    Store.getInvoices().forEach((inv) => {
      (inv.items || []).forEach((it) => {
        rows.push({
          MaHoaDon: inv.code,
          Ngay: inv.dateKey,
          TrangThaiHD: inv.status,
          TenMon: it.name,
          SoLuong: it.qty,
          DonGia: it.price,
          ThanhTien: it.price * it.qty,
          GhiChuMon: it.note || ""
        });
      });
    });
    return rows;
  }

  function buildStockInRows() {
    return Store.getStockIns().map((r) => ({
      ID: r.id || "",
      MaPhieu: r.code || "",
      ThoiGian: r.createdAt || "",
      Ngay: r.dateKey || "",
      NhaCungCap: r.supplier || "",
      NguoiNhap: r.staffName || "",
      TongTienNhap: Number(r.totalAmount) || 0,
      GhiChu: r.note || "",
      TomTatHang: (r.items || []).map((x) => `${x.name} (${x.qty} ${x.unit})`).join("; "),
      ChiTietJSON: JSON.stringify(r.items || [])
    }));
  }

  function buildStocktakeRows() {
    return Store.getStocktakes().map((a) => ({
      ID: a.id || "",
      MaPhieu: a.code || "",
      ThoiGian: a.createdAt || "",
      Ngay: a.dateKey || "",
      NguoiKiem: a.auditor || "",
      DaKiem: Number(a.countedCount) || 0,
      Khop: Number(a.matchedCount) || 0,
      LechThua: Number(a.surplusCount) || 0,
      LechThieu: Number(a.shortageCount) || 0,
      GiaTriLech: Number(a.netValue) || 0,
      GhiChu: a.note || "",
      ChiTietJSON: JSON.stringify(a.items || [])
    }));
  }

  function buildTableRows() {
    return Store.getTables().map((t) => ({
      ID: t.id || "",
      TenBan: t.name || "",
      KhuVuc: t.area || "",
      SoCho: Number(t.seats) || 4,
      GhiChu: t.note || ""
    }));
  }

  function appendSheetWithFallback(wb, rows, sheetName, emptyHeaders, colWidths) {
    const data = rows.length ? rows : [emptyHeaders.reduce((acc, h) => { acc[h] = ""; return acc; }, {})];
    const ws = XLSX.utils.json_to_sheet(data);
    if (colWidths) ws["!cols"] = colWidths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  function getTimestampSlug() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  // Xuất 1 file Excel tổng hợp đầy đủ Thực đơn + Kho hàng + Hóa đơn (+ Chi tiết món)
  function exportFullExcel() {
    if (!ensureXlsxLoaded()) return;
    const wb = XLSX.utils.book_new();

    appendSheetWithFallback(
      wb,
      buildMenuRows(),
      "ThucDon",
      ["ID", "MaMon", "TenMon", "DanhMuc", "GiaBan", "GiaVon", "TrangThai", "MoTa", "CongThucTomTat", "CongThucJSON", "HinhAnh"],
      [14, 10, 26, 16, 12, 12, 12, 22, 30, 24, 22]
    );

    appendSheetWithFallback(
      wb,
      buildRecipeDetailRows(),
      "CongThucMon",
      ["MaMon", "TenMon", "MaHangKho", "TenNguyenLieu", "DinhLuong", "DonViDo", "QuyDoiTruKho", "DonViKho"],
      [10, 24, 12, 24, 12, 10, 14, 10]
    );

    appendSheetWithFallback(
      wb,
      buildInventoryRows(),
      "KhoHang",
      ["ID", "MaHang", "TenHang", "NhomHang", "DonVi", "TonKho", "TonToiThieu", "GiaNhap", "HanSuDung", "GhiChu"],
      [14, 10, 26, 20, 10, 10, 12, 12, 14, 24]
    );

    appendSheetWithFallback(
      wb,
      buildInvoiceRows(),
      "HoaDon",
      ["ID", "MaHoaDon", "ThoiGian", "Ngay", "TrangThai", "HinhThuc", "ThanhToan", "TamTinh", "GiamGia", "PhiGiao", "TongTien", "TongGiaVon", "KhachDua", "TienThoi", "GhiChuKhach", "LyDoHuy", "TomTatMon", "ChiTietJSON"],
      [14, 16, 22, 12, 12, 12, 14, 12, 10, 10, 14, 12, 12, 12, 22, 18, 34, 24]
    );

    appendSheetWithFallback(
      wb,
      buildInvoiceDetailRows(),
      "ChiTietHoaDon",
      ["MaHoaDon", "Ngay", "TrangThaiHD", "TenMon", "SoLuong", "DonGia", "ThanhTien", "GhiChuMon"],
      [16, 12, 12, 26, 10, 12, 14, 20]
    );

    appendSheetWithFallback(
      wb,
      buildStockInRows(),
      "PhieuNhapKho",
      ["ID", "MaPhieu", "ThoiGian", "Ngay", "NhaCungCap", "NguoiNhap", "TongTienNhap", "GhiChu", "TomTatHang", "ChiTietJSON"],
      [14, 15, 22, 12, 20, 15, 14, 20, 32, 24]
    );

    appendSheetWithFallback(
      wb,
      buildStocktakeRows(),
      "PhieuKiemKho",
      ["ID", "MaPhieu", "ThoiGian", "Ngay", "NguoiKiem", "DaKiem", "Khop", "LechThua", "LechThieu", "GiaTriLech", "GhiChu", "ChiTietJSON"],
      [14, 15, 22, 12, 16, 10, 10, 10, 10, 14, 22, 24]
    );

    appendSheetWithFallback(
      wb,
      buildTableRows(),
      "SoDoBan",
      ["ID", "TenBan", "KhuVuc", "SoCho", "GhiChu"],
      [14, 18, 18, 8, 24]
    );

    const fileName = `Backup_TongHop_${getTimestampSlug()}.xlsx`;
    XLSX.writeFile(wb, fileName);
    Store.saveMeta({ lastBackupAt: new Date().toISOString() });
    Utils.toast(`Đã tải về file ${fileName}`, "success");
    render();
  }

  function exportSingleExcel(type) {
    if (!ensureXlsxLoaded()) return;
    const wb = XLSX.utils.book_new();
    const slug = getTimestampSlug();
    let fileName = "";

    if (type === "menu") {
      appendSheetWithFallback(wb, buildMenuRows(), "ThucDon", ["ID", "MaMon", "TenMon", "DanhMuc", "GiaBan", "GiaVon", "TrangThai", "MoTa", "CongThucTomTat", "CongThucJSON", "HinhAnh"], [14, 10, 26, 16, 12, 12, 12, 22, 30, 24, 22]);
      appendSheetWithFallback(wb, buildRecipeDetailRows(), "CongThucMon", ["MaMon", "TenMon", "MaHangKho", "TenNguyenLieu", "DinhLuong", "DonViDo", "QuyDoiTruKho", "DonViKho"], [10, 24, 12, 24, 12, 10, 14, 10]);
      fileName = `ThucDon_${slug}.xlsx`;
    } else if (type === "inventory") {
      appendSheetWithFallback(wb, buildInventoryRows(), "KhoHang", ["ID", "MaHang", "TenHang", "NhomHang", "DonVi", "TonKho", "TonToiThieu", "GiaNhap", "HanSuDung", "GhiChu"], [14, 10, 26, 20, 10, 10, 12, 12, 14, 24]);
      fileName = `KhoHang_${slug}.xlsx`;
    } else if (type === "invoices") {
      appendSheetWithFallback(wb, buildInvoiceRows(), "HoaDon", ["ID", "MaHoaDon", "ThoiGian", "Ngay", "TrangThai", "HinhThuc", "ThanhToan", "TamTinh", "GiamGia", "PhiGiao", "TongTien", "TongGiaVon", "KhachDua", "TienThoi", "GhiChuKhach", "LyDoHuy", "TomTatMon", "ChiTietJSON"], [14, 16, 22, 12, 12, 12, 14, 12, 10, 10, 14, 12, 12, 12, 22, 18, 34, 24]);
      appendSheetWithFallback(wb, buildInvoiceDetailRows(), "ChiTietHoaDon", ["MaHoaDon", "Ngay", "TrangThaiHD", "TenMon", "SoLuong", "DonGia", "ThanhTien", "GhiChuMon"], [16, 12, 12, 26, 10, 12, 14, 20]);
      fileName = `HoaDon_${slug}.xlsx`;
    }

    XLSX.writeFile(wb, fileName);
    Store.saveMeta({ lastBackupAt: new Date().toISOString() });
    Utils.toast(`Đã xuất file ${fileName}`, "success");
    render();
  }

  // Đọc file Excel backup để chuẩn bị khôi phục
  function handleFileImport(inputEl) {
    if (!ensureXlsxLoaded()) return;
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
        const parsed = { fileName: file.name, menu: [], inventory: [], invoices: [], tables: [] };

        if (wb.Sheets["ThucDon"]) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets["ThucDon"]);
          parsed.menu = rows
            .filter((r) => r.TenMon && String(r.TenMon).trim())
            .map((r) => {
              let recipe = [];
              try { recipe = r.CongThucJSON ? JSON.parse(r.CongThucJSON) : []; } catch (_) {}
              return {
                id: r.ID || Utils.generateId("MN"),
                code: r.MaMon || "",
                name: String(r.TenMon).trim(),
                category: r.DanhMuc || "Khác",
                price: Number(r.GiaBan) || 0,
                cost: Number(r.GiaVon) || 0,
                available: String(r.TrangThai || "").trim() !== "Hết món",
                desc: r.MoTa || "",
                image: r.HinhAnh || "",
                recipe: Array.isArray(recipe) ? recipe : []
              };
            });
        }

        if (wb.Sheets["KhoHang"]) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets["KhoHang"]);
          parsed.inventory = rows
            .filter((r) => r.TenHang && String(r.TenHang).trim())
            .map((r) => ({
              id: r.ID || Utils.generateId("KH"),
              code: r.MaHang || "",
              name: String(r.TenHang).trim(),
              group: r.NhomHang || "Khác",
              unit: r.DonVi || "cái",
              qty: Number(r.TonKho) || 0,
              minQty: Number(r.TonToiThieu) || 0,
              importPrice: Number(r.GiaNhap) || 0,
              expiryDate: r.HanSuDung || "",
              note: r.GhiChu || ""
            }));
        }

        if (wb.Sheets["HoaDon"]) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets["HoaDon"]);
          parsed.invoices = rows
            .filter((r) => r.MaHoaDon && String(r.MaHoaDon).trim())
            .map((r) => {
              let items = [];
              try { items = r.ChiTietJSON ? JSON.parse(r.ChiTietJSON) : []; } catch (_) {}
              return {
                id: r.ID || Utils.generateId("INV"),
                code: String(r.MaHoaDon).trim(),
                createdAt: r.ThoiGian || new Date().toISOString(),
                dateKey: r.Ngay || Utils.todayKey(),
                status: r.TrangThai || "Hoàn thành",
                orderType: r.HinhThuc || "Tại quán",
                paymentMethod: r.ThanhToan || "Tiền mặt",
                subtotal: Number(r.TamTinh) || 0,
                discount: Number(r.GiamGia) || 0,
                shippingFee: Number(r.PhiGiao) || 0,
                total: Number(r.TongTien) || 0,
                totalCost: Number(r.TongGiaVon) || 0,
                cashReceived: Number(r.KhachDua) || 0,
                change: Number(r.TienThoi) || 0,
                customerNote: r.GhiChuKhach || "",
                cancelReason: r.LyDoHuy || "",
                items
              };
            });
        }

        if (wb.Sheets["SoDoBan"]) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets["SoDoBan"]);
          parsed.tables = rows
            .filter((r) => r.TenBan && String(r.TenBan).trim())
            .map((r) => ({
              id: r.ID || Utils.generateId("TB"),
              name: String(r.TenBan).trim(),
              area: r.KhuVuc || "Trong nhà",
              seats: Number(r.SoCho) || 4,
              note: r.GhiChu || ""
            }));
        }

        state.importPreview = parsed;
        Utils.toast("Đã đọc xong file Excel. Chọn chế độ khôi phục bên dưới.", "success");
        render();
      } catch (err) {
        console.error(err);
        Utils.toast("File Excel không hợp lệ hoặc bị lỗi định dạng", "error");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function applyImport(mode = "merge") {
    const p = state.importPreview;
    if (!p) return;

    if (mode === "overwrite") {
      if (!confirm("Chế độ GHI ĐÈ sẽ thay thế dữ liệu hiện tại của các sheet có trong file Excel. Tiếp tục?")) return;
      if (p.menu.length) Store.saveMenu(p.menu);
      if (p.inventory.length) Store.saveInventory(p.inventory);
      if (p.invoices.length) Store.saveInvoices(p.invoices);
      if (p.tables && p.tables.length) Store.saveTables(p.tables);
    } else {
      // Gộp thêm (tránh trùng ID)
      const mergeById = (oldList, newList) => {
        const map = new Map(oldList.map((i) => [i.id, i]));
        newList.forEach((i) => map.set(i.id, i));
        return Array.from(map.values());
      };
      if (p.menu.length) Store.saveMenu(mergeById(Store.getMenu(), p.menu));
      if (p.inventory.length) Store.saveInventory(mergeById(Store.getInventory(), p.inventory));
      if (p.invoices.length) Store.saveInvoices(mergeById(Store.getInvoices(), p.invoices));
      if (p.tables && p.tables.length) Store.saveTables(mergeById(Store.getTables(), p.tables));
    }

    // Tự động bổ sung danh mục thực đơn & nhóm hàng mới có trong file khôi phục
    const s = Store.getSettings();
    const menuCats = new Set(s.categories);
    Store.getMenu().forEach((m) => { if (m.category) menuCats.add(m.category); });
    const invGrps = new Set(s.inventoryGroups);
    Store.getInventory().forEach((it) => { if (it.group) invGrps.add(it.group); });
    s.categories = Array.from(menuCats);
    s.inventoryGroups = Array.from(invGrps);
    Store.saveSettings(s);

    state.importPreview = null;
    Utils.toast("Khôi phục dữ liệu từ file Excel thành công!", "success");
    render();
  }

  function render() {
    const menuCount = Store.getMenu().length;
    const invCount = Store.getInventory().length;
    const billCount = Store.getInvoices().length;
    const meta = Store.getMeta();

    document.getElementById("main-content").innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <div class="card-title">📥 Backup toàn bộ dữ liệu về máy bằng file Excel (.xlsx)</div>
            <div class="text-muted" style="font-size:12.5px;margin-top:2px;">
              1 file Excel gồm đầy đủ các sheet: <strong>ThucDon</strong>, <strong>CongThucMon</strong>, <strong>KhoHang</strong>, <strong>HoaDon</strong>, <strong>ChiTietHoaDon</strong>, <strong>PhieuNhapKho</strong>, <strong>PhieuKiemKho</strong> và <strong>SoDoBan</strong>.
            </div>
          </div>
          <span class="badge ${meta.lastBackupAt ? "badge-success" : "badge-warning"}">
            ${meta.lastBackupAt ? `Backup gần nhất: ${Utils.formatDateTime(meta.lastBackupAt)}` : "Chưa từng backup"}
          </span>
        </div>

        <button class="btn btn-primary btn-lg" onclick="AppPages.backup.exportFullExcel()">
          ⬇️ Tải file Excel Backup tổng hợp (Thực đơn + Kho hàng + Hóa đơn)
        </button>

        <div class="backup-option-grid">
          <div class="backup-tile">
            <div class="font-bold">🍜 Thực đơn</div>
            <div class="text-muted">Hiện có <strong>${menuCount}</strong> món</div>
            <button class="btn btn-outline btn-sm" onclick="AppPages.backup.exportSingleExcel('menu')">Xuất riêng Thực đơn (.xlsx)</button>
          </div>
          <div class="backup-tile">
            <div class="font-bold">📦 Kho hàng</div>
            <div class="text-muted">Hiện có <strong>${invCount}</strong> mặt hàng</div>
            <button class="btn btn-outline btn-sm" onclick="AppPages.backup.exportSingleExcel('inventory')">Xuất riêng Kho hàng (.xlsx)</button>
          </div>
          <div class="backup-tile">
            <div class="font-bold">🧾 Hóa đơn</div>
            <div class="text-muted">Hiện có <strong>${billCount}</strong> hóa đơn</div>
            <button class="btn btn-outline btn-sm" onclick="AppPages.backup.exportSingleExcel('invoices')">Xuất riêng Hóa đơn (.xlsx)</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">📤 Khôi phục (Nhập) dữ liệu từ file Excel đã backup</div>
            <div class="text-muted" style="font-size:12.5px;margin-top:2px;">
              Chọn lại file <code>.xlsx</code> đã xuất từ hệ thống (hoặc file Excel đúng tên sheet <code>ThucDon</code>, <code>KhoHang</code>, <code>HoaDon</code>) để nạp lại dữ liệu.
            </div>
          </div>
        </div>

        <input type="file" accept=".xlsx,.xls" class="input" style="max-width:420px;" onchange="AppPages.backup.handleFileImport(this)" />

        ${state.importPreview ? `
          <div style="margin-top:14px;padding:14px;border-radius:10px;background:var(--info-soft);border:1px solid #bfdbfe;">
            <div class="font-bold" style="margin-bottom:6px;">📄 Đã đọc file: ${Utils.escapeHtml(state.importPreview.fileName)}</div>
            <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px;">
              <span>🍜 Thực đơn: <strong>${state.importPreview.menu.length}</strong> dòng</span>
              <span>📦 Kho hàng: <strong>${state.importPreview.inventory.length}</strong> dòng</span>
              <span>🧾 Hóa đơn: <strong>${state.importPreview.invoices.length}</strong> dòng</span>
            </div>
            <div class="toolbar-group">
              <button class="btn btn-success" onclick="AppPages.backup.applyImport('merge')">Gộp thêm vào dữ liệu hiện tại</button>
              <button class="btn btn-danger" onclick="AppPages.backup.applyImport('overwrite')">Ghi đè dữ liệu cũ</button>
              <button class="btn btn-outline" onclick="AppPages.backup.cancelImport()">Hủy</button>
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  return {
    title: "Backup & Khôi phục Excel",
    subtitle: "Sao lưu thực đơn, kho hàng, hóa đơn về máy tính bằng file Excel (.xlsx)",
    render,
    exportFullExcel,
    exportSingleExcel,
    handleFileImport,
    applyImport,
    cancelImport() { state.importPreview = null; render(); }
  };
})();
