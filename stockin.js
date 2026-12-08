/* ==========================================================================
   STOCKIN.JS - TRANG NHẬP KHO HÀNG LOẠT & LỊCH SỬ PHIẾU NHẬP KHO
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.stockin = (function () {
  const state = {
    tab: "create", // "create" | "history"
    searchPick: "",
    pickDropdownOpen: false,
    supplier: "",
    staffName: "",
    note: "",
    updateImportPrice: true,
    rows: [], // { invId, qty, unit, unitPrice, expiryDate }
    // Lọc lịch sử
    histSearch: "",
    histFrom: "",
    histTo: ""
  };

  function generateReceiptCode() {
    const d = new Date();
    const ymd = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rand = String(Math.floor(1000 + Math.random() * 9000));
    return `PN${ymd}-${rand}`;
  }

  function getPickMatches() {
    const list = Store.getInventory();
    const addedIds = new Set(state.rows.map((r) => r.invId));
    return list
      .filter((i) => Utils.matchesQuery(`${i.name || ""} ${i.code || ""} ${i.group || ""}`, state.searchPick))
      .map((i) => ({ ...i, added: addedIds.has(i.id) }))
      .slice(0, 12);
  }

  function renderPickDropdownInner() {
    const matches = getPickMatches();
    if (!matches.length) {
      return `<div class="search-option-empty">Không tìm thấy hàng hóa khớp "${Utils.escapeHtml(state.searchPick)}"</div>`;
    }
    return matches.map((it) => `
      <div class="search-option" onmousedown="event.preventDefault(); AppPages.stockin.addItemRow('${it.id}')">
        <div class="search-option-main">
          <div class="search-option-title">${Utils.escapeHtml(it.name)} ${it.added ? '<span class="badge badge-info" style="margin-left:4px;">Đã thêm</span>' : ""}</div>
          <div class="search-option-sub">Mã: ${Utils.escapeHtml(it.code || "—")} • Nhóm: ${Utils.escapeHtml(it.group || "Khác")}</div>
        </div>
        <div class="text-right" style="white-space:nowrap;">
          <div class="font-bold" style="font-size:12.5px;">Tồn: ${Utils.formatQty(it.qty)} ${Utils.escapeHtml(it.unit)}</div>
          <div class="search-option-sub">Giá nhập: ${Utils.formatMoney(it.importPrice || 0)}</div>
        </div>
      </div>
    `).join("");
  }

  function openPickDropdown() {
    state.pickDropdownOpen = true;
    const dd = document.getElementById("si-pick-dropdown");
    if (dd) {
      dd.innerHTML = renderPickDropdownInner();
      dd.classList.remove("hidden");
    }
  }

  function closePickDropdown() {
    state.pickDropdownOpen = false;
    const dd = document.getElementById("si-pick-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  function onSearchPickInput(val) {
    state.searchPick = val;
    state.pickDropdownOpen = true;
    const dd = document.getElementById("si-pick-dropdown");
    if (dd) {
      dd.innerHTML = renderPickDropdownInner();
      dd.classList.remove("hidden");
    }
  }

  function addItemRow(invId) {
    const inv = Store.getInventory().find((i) => i.id === invId);
    if (!inv) return;
    const existing = state.rows.find((r) => r.invId === invId);
    if (existing) {
      existing.qty = +(Number(existing.qty || 0) + 1).toFixed(4);
    } else {
      state.rows.push({
        invId: inv.id,
        qty: 1,
        unit: inv.unit,
        unitPrice: Number(inv.importPrice) || 0,
        expiryDate: inv.expiryDate || ""
      });
    }
    state.searchPick = "";
    state.pickDropdownOpen = false;
    render();
    const pickEl = document.getElementById("si-pick-input");
    if (pickEl) pickEl.focus();
  }

  function handleQuickPickEnter() {
    const matches = getPickMatches();
    const qNorm = Utils.normalizeText(state.searchPick);
    const exact = matches.find((i) => Utils.normalizeText(i.code) === qNorm) || matches[0];
    if (exact) {
      addItemRow(exact.id);
    } else {
      Utils.toast("Không tìm thấy hàng hóa khớp từ khóa/mã vừa nhập", "warning");
    }
  }

  function updateRow(idx, field, val) {
    if (!state.rows[idx]) return;
    if (field === "unit") {
      const inv = Store.getInventory().find((i) => i.id === state.rows[idx].invId);
      const oldUnit = state.rows[idx].unit;
      state.rows[idx].unit = val;
      // Quy đổi đơn giá nhập tương ứng theo đơn vị mới cho tiện
      if (inv && oldUnit !== val) {
        const conv = Utils.convertUnit(1, val, inv.unit);
        state.rows[idx].unitPrice = Math.round((Number(inv.importPrice) || 0) * conv.value);
      }
      render();
      return;
    }
    state.rows[idx][field] = val;
    if (field === "qty" || field === "unitPrice") {
      Utils.preserveFocus(render);
    }
  }

  function removeRow(idx) {
    state.rows.splice(idx, 1);
    render();
  }

  function clearForm() {
    state.rows = [];
    state.supplier = "";
    state.note = "";
    render();
  }

  function calcRowsDetail() {
    const invMap = new Map(Store.getInventory().map((i) => [i.id, i]));
    let grandTotal = 0;
    const details = state.rows.map((r) => {
      const inv = invMap.get(r.invId);
      const qty = Math.max(0, Number(r.qty) || 0);
      const unitPrice = Math.max(0, Number(r.unitPrice) || 0);
      const lineTotal = Math.round(qty * unitPrice);
      const conv = inv ? Utils.convertUnit(qty, r.unit || inv.unit, inv.unit) : { value: qty };
      const addInInvUnit = +(conv.value).toFixed(4);
      const pricePerInvUnit = addInInvUnit > 0 ? Math.round(lineTotal / addInInvUnit) : 0;
      grandTotal += lineTotal;
      return {
        ...r,
        inv,
        qty,
        unitPrice,
        lineTotal,
        addInInvUnit,
        pricePerInvUnit
      };
    }).filter((d) => d.inv);
    return { details, grandTotal };
  }

  function submitReceipt() {
    const { details, grandTotal } = calcRowsDetail();
    const valid = details.filter((d) => d.qty > 0 && d.addInInvUnit > 0);
    if (!valid.length) {
      Utils.toast("Chưa có mặt hàng nào có số lượng nhập > 0", "warning");
      return;
    }

    const code = generateReceiptCode();
    const inventory = Store.getInventory();
    const invMap = new Map(inventory.map((i) => [i.id, i]));
    const receiptItems = [];

    valid.forEach((d) => {
      const inv = invMap.get(d.invId);
      if (!inv) return;
      const oldQty = Number(inv.qty) || 0;
      const newQty = +(oldQty + d.addInInvUnit).toFixed(4);
      inv.qty = newQty;
      if (state.updateImportPrice && d.pricePerInvUnit > 0) {
        inv.importPrice = d.pricePerInvUnit;
      }
      if (d.expiryDate) {
        inv.expiryDate = d.expiryDate;
      }
      inv.updatedAt = new Date().toISOString();

      receiptItems.push({
        invId: inv.id,
        code: inv.code,
        name: inv.name,
        qty: d.qty,
        unit: d.unit || inv.unit,
        addInInvUnit: d.addInInvUnit,
        invUnit: inv.unit,
        unitPrice: d.unitPrice,
        lineTotal: d.lineTotal,
        expiryDate: d.expiryDate || ""
      });

      Store.addStockLog({
        itemCode: inv.code,
        itemName: inv.name,
        type: "Nhập kho",
        delta: d.addInInvUnit,
        afterQty: newQty,
        unit: inv.unit,
        note: `Phiếu ${code}${state.supplier.trim() ? ` - NCC: ${state.supplier.trim()}` : ""}${d.unit !== inv.unit ? ` (${d.qty} ${d.unit})` : ""}`
      });
    });

    Store.saveInventory(inventory);

    const receipt = {
      id: Utils.generateId("PN"),
      code,
      createdAt: new Date().toISOString(),
      dateKey: Utils.todayKey(),
      supplier: state.supplier.trim(),
      staffName: state.staffName.trim(),
      note: state.note.trim(),
      totalAmount: grandTotal,
      items: receiptItems
    };
    Store.addStockIn(receipt);

    Utils.toast(`Đã nhập kho ${valid.length} mặt hàng (${code})`, "success");
    clearForm();
  }

  function viewReceiptDetail(id) {
    const rec = Store.getStockIns().find((r) => r.id === id);
    if (!rec) return;
    App.openModal({
      title: `Chi tiết phiếu nhập kho ${rec.code}`,
      large: true,
      body: `
        <div class="form-grid" style="margin-bottom:14px;background:var(--bg-subtle);padding:12px;border-radius:10px;">
          <div><strong>Thời gian:</strong> ${Utils.formatDateTime(rec.createdAt)}</div>
          <div><strong>Nhà cung cấp:</strong> ${Utils.escapeHtml(rec.supplier || "—")}</div>
          <div><strong>Người nhập:</strong> ${Utils.escapeHtml(rec.staffName || "—")}</div>
          <div><strong>Tổng tiền nhập:</strong> <span class="font-bold text-success">${Utils.formatMoney(rec.totalAmount)}</span></div>
          ${rec.note ? `<div class="form-group full"><strong>Ghi chú:</strong> ${Utils.escapeHtml(rec.note)}</div>` : ""}
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Hàng hóa</th>
                <th class="text-right">SL nhập</th>
                <th class="text-right">Quy đổi cộng kho</th>
                <th class="text-right">Đơn giá</th>
                <th class="text-right">Thành tiền</th>
                <th>HSD</th>
              </tr>
            </thead>
            <tbody>
              ${(rec.items || []).map((it) => `
                <tr>
                  <td class="font-bold">${Utils.escapeHtml(it.name)}</td>
                  <td class="text-right">${Utils.formatQty(it.qty)} ${Utils.escapeHtml(it.unit)}</td>
                  <td class="text-right text-success font-bold">+${Utils.formatQty(it.addInInvUnit)} ${Utils.escapeHtml(it.invUnit)}</td>
                  <td class="text-right">${Utils.formatMoney(it.unitPrice)}</td>
                  <td class="text-right font-bold">${Utils.formatMoney(it.lineTotal)}</td>
                  <td>${it.expiryDate ? Utils.formatDateVN(it.expiryDate) : "—"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `,
      footer: `
        <button class="btn btn-primary" onclick="App.closeModal()">Đóng</button>
      `
    });
  }

  function exportHistoryExcel() {
    if (typeof XLSX === "undefined") {
      Utils.toast("Không tải được thư viện Excel (kiểm tra kết nối mạng)", "error");
      return;
    }
    const list = Store.getStockIns();
    if (!list.length) {
      Utils.toast("Chưa có phiếu nhập kho nào để xuất", "warning");
      return;
    }
    const wb = XLSX.utils.book_new();
    const rows = [];
    list.forEach((rec) => {
      (rec.items || []).forEach((it) => {
        rows.push({
          MaPhieu: rec.code,
          Ngay: rec.dateKey,
          ThoiGian: Utils.formatDateTime(rec.createdAt),
          NhaCungCap: rec.supplier || "",
          NguoiNhap: rec.staffName || "",
          TenHang: it.name,
          SoLuongNhap: it.qty,
          DonViNhap: it.unit,
          CongKho: it.addInInvUnit,
          DonViKho: it.invUnit,
          DonGia: it.unitPrice,
          ThanhTien: it.lineTotal,
          HSD: it.expiryDate || "",
          GhiChu: rec.note || ""
        });
      });
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [{ wch: 15 }, { wch: 12 }, { wch: 18 }, { wch: 20 }, { wch: 15 }, { wch: 24 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, ws, "PhieuNhapKho");
    XLSX.writeFile(wb, `LichSuNhapKho_${Utils.todayKey()}.xlsx`);
    Utils.toast("Đã xuất lịch sử phiếu nhập kho ra Excel!", "success");
  }

  function renderCreateTab() {
    const inventory = Store.getInventory();
    const { details, grandTotal } = calcRowsDetail();

    if (!inventory.length) {
      return `
        <div class="empty-state">
          <div class="empty-icon">🚚</div>
          <div class="empty-title">Kho chưa có danh sách hàng hóa</div>
          <div class="empty-desc">Hãy tạo trước các mặt hàng / nguyên liệu ở trang Hàng hóa để lập phiếu nhập kho hàng loạt.</div>
          <button class="btn btn-primary" onclick="App.navigate('inventory')">📦 Sang trang Hàng hóa tạo mặt hàng</button>
        </div>
      `;
    }

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="form-grid" style="grid-template-columns:repeat(3, minmax(0, 1fr));margin-bottom:12px;">
          <div class="form-group">
            <label class="form-label">Nhà cung cấp / Chợ / Mối hàng</label>
            <input id="si-supplier" class="input" placeholder="VD: Đại lý Minh Phát, Chợ Đà Lạt..." value="${Utils.escapeHtml(state.supplier)}" oninput="AppPages.stockin.setField('supplier', this.value)" />
          </div>
          <div class="form-group">
            <label class="form-label">Người nhập / Ca trực</label>
            <input id="si-staff" class="input" placeholder="VD: Ca sáng, Quản lí..." value="${Utils.escapeHtml(state.staffName)}" oninput="AppPages.stockin.setField('staffName', this.value)" />
          </div>
          <div class="form-group">
            <label class="form-label">Ghi chú phiếu nhập</label>
            <input id="si-note" class="input" placeholder="Số hóa đơn NCC, tiền nợ..." value="${Utils.escapeHtml(state.note)}" oninput="AppPages.stockin.setField('note', this.value)" />
          </div>
        </div>

        <div class="toolbar" style="margin-bottom:0;">
          <div class="search-picker" style="flex:1;max-width:540px;">
            <input id="si-pick-input" class="input" autocomplete="off"
              placeholder="🔍 Gõ tên, mã hàng hóa (không dấu được) để chọn hoặc bấm Enter..."
              value="${Utils.escapeHtml(state.searchPick)}"
              onfocus="AppPages.stockin.openPickDropdown()"
              onblur="AppPages.stockin.closePickDropdown()"
              oninput="AppPages.stockin.onSearchPickInput(this.value)"
              onkeydown="if(event.key==='Enter'){ event.preventDefault(); AppPages.stockin.handleQuickPickEnter(); }" />
            <div id="si-pick-dropdown" class="search-dropdown ${state.pickDropdownOpen ? "" : "hidden"}">
              ${state.pickDropdownOpen ? renderPickDropdownInner() : ""}
            </div>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-outline btn-sm" onclick="App.navigate('inventory')">+ Tạo mã hàng mới ở Kho</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">Danh sách hàng trong phiếu nhập (${details.length} mặt hàng)</div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
            <input type="checkbox" ${state.updateImportPrice ? "checked" : ""} onchange="AppPages.stockin.setField('updateImportPrice', this.checked)" />
            Tự cập nhật giá nhập mới nhất vào kho
          </label>
        </div>

        ${details.length === 0
          ? `<div class="text-center text-muted" style="padding:36px 12px;">Chưa chọn hàng hóa nào. Bấm vào các nút gợi ý ở trên hoặc tìm tên/mã hàng để thêm vào phiếu nhập.</div>`
          : `<div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Hàng hóa</th>
                    <th style="width:110px;">SL nhập</th>
                    <th style="width:100px;">Đơn vị</th>
                    <th>Quy đổi cộng kho</th>
                    <th style="width:130px;">Đơn giá nhập</th>
                    <th class="text-right">Thành tiền</th>
                    <th style="width:135px;">HSD mới</th>
                    <th style="width:44px;"></th>
                  </tr>
                </thead>
                <tbody>
                  ${details.map((d, idx) => {
                    const units = Utils.getCompatibleUnits(d.inv.unit);
                    const chosenUnit = units.includes(d.unit) ? d.unit : d.inv.unit;
                    return `
                      <tr>
                        <td>
                          <div class="font-bold">${Utils.escapeHtml(d.inv.name)}</div>
                          <div class="text-muted" style="font-size:11.5px;">Tồn hiện tại: ${Utils.formatQty(d.inv.qty)} ${Utils.escapeHtml(d.inv.unit)}</div>
                        </td>
                        <td>
                          <input id="si-qty-${idx}" type="number" min="0" step="any" class="input" value="${d.qty}" oninput="AppPages.stockin.updateRow(${idx}, 'qty', this.value)" />
                        </td>
                        <td>
                          <select class="select" onchange="AppPages.stockin.updateRow(${idx}, 'unit', this.value)">
                            ${units.map((u) => `<option value="${Utils.escapeHtml(u)}" ${chosenUnit === u ? "selected" : ""}>${Utils.escapeHtml(u)}</option>`).join("")}
                          </select>
                        </td>
                        <td class="text-success font-bold">+${Utils.formatQty(d.addInInvUnit)} ${Utils.escapeHtml(d.inv.unit)}</td>
                        <td>
                          <input id="si-price-${idx}" type="number" min="0" step="500" class="input" value="${d.unitPrice}" oninput="AppPages.stockin.updateRow(${idx}, 'unitPrice', this.value)" />
                        </td>
                        <td class="text-right font-bold">${Utils.formatMoney(d.lineTotal)}</td>
                        <td>
                          <input type="date" class="input" value="${Utils.escapeHtml(d.expiryDate || "")}" onchange="AppPages.stockin.updateRow(${idx}, 'expiryDate', this.value)" />
                        </td>
                        <td class="text-center">
                          <button class="icon-btn text-danger" onclick="AppPages.stockin.removeRow(${idx})" title="Xóa dòng">✕</button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>

            <div class="toolbar" style="margin-top:16px;margin-bottom:0;padding-top:14px;border-top:1px solid var(--border);">
              <div>
                <div class="text-muted" style="font-size:12px;">Tổng tiền phiếu nhập</div>
                <div style="font-size:22px;font-weight:800;color:var(--primary);">${Utils.formatMoney(grandTotal)}</div>
              </div>
              <div class="toolbar-group">
                <button class="btn btn-outline" onclick="AppPages.stockin.clearForm()">Xóa nháp</button>
                <button class="btn btn-primary btn-lg" onclick="AppPages.stockin.submitReceipt()">✓ Lưu & Nhập kho</button>
              </div>
            </div>`
        }
      </div>
    `;
  }

  function renderHistoryTab() {
    const all = Store.getStockIns();
    const q = state.histSearch.trim().toLowerCase();
    const filtered = all.filter((r) => {
      if (!Utils.matchesQuery(`${r.code || ""} ${r.supplier || ""} ${r.note || ""}`, state.histSearch)) return false;
      if (state.histFrom && r.dateKey < state.histFrom) return false;
      if (state.histTo && r.dateKey > state.histTo) return false;
      return true;
    });
    const sumAmount = filtered.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <input id="si-hist-search" class="input" style="width:230px;" placeholder="🔍 Mã phiếu, nhà cung cấp..." value="${Utils.escapeHtml(state.histSearch)}" oninput="AppPages.stockin.setHistFilter('histSearch', this.value)" />
            <input type="date" class="input" style="width:auto;" value="${state.histFrom}" onchange="AppPages.stockin.setHistFilter('histFrom', this.value)" />
            <input type="date" class="input" style="width:auto;" value="${state.histTo}" onchange="AppPages.stockin.setHistFilter('histTo', this.value)" />
          </div>
          <div class="toolbar-group">
            <span class="badge badge-info">${filtered.length} phiếu</span>
            <span class="badge badge-success">Tổng chi nhập: ${Utils.formatMoney(sumAmount)}</span>
            <button class="btn btn-outline btn-sm" onclick="AppPages.stockin.exportHistoryExcel()">📥 Xuất Excel</button>
          </div>
        </div>
      </div>

      ${all.length === 0
        ? `<div class="empty-state">
            <div class="empty-icon">📋</div>
            <div class="empty-title">Chưa có phiếu nhập kho nào</div>
            <div class="empty-desc">Lập phiếu nhập kho đầu tiên để cộng tồn nhiều mặt hàng cùng lúc và theo dõi chi phí nhập hàng.</div>
            <button class="btn btn-primary" onclick="AppPages.stockin.setTab('create')">+ Tạo phiếu nhập kho</button>
          </div>`
        : `<div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Mã phiếu</th>
                    <th>Thời gian</th>
                    <th>Nhà cung cấp</th>
                    <th>Người nhập</th>
                    <th class="text-center">Số mặt hàng</th>
                    <th class="text-right">Tổng tiền nhập</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((r) => `
                    <tr>
                      <td class="font-bold">${Utils.escapeHtml(r.code)}</td>
                      <td>${Utils.formatDateTime(r.createdAt)}</td>
                      <td>${Utils.escapeHtml(r.supplier || "—")}</td>
                      <td>${Utils.escapeHtml(r.staffName || "—")}</td>
                      <td class="text-center"><span class="badge badge-neutral">${(r.items || []).length} món</span></td>
                      <td class="text-right font-bold">${Utils.formatMoney(r.totalAmount)}</td>
                      <td class="text-right" style="white-space:nowrap;">
                        <button class="btn btn-outline btn-sm" onclick="AppPages.stockin.viewReceiptDetail('${r.id}')">Xem</button>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>`
      }
    `;
  }

  function render() {
    const count = Store.getStockIns().length;
    document.getElementById("main-content").innerHTML = `
      <div class="pos-subtabs">
        <button class="pos-subtab ${state.tab === "create" ? "active" : ""}" onclick="AppPages.stockin.setTab('create')">🚚 Tạo phiếu nhập kho</button>
        <button class="pos-subtab ${state.tab === "history" ? "active" : ""}" onclick="AppPages.stockin.setTab('history')">📋 Lịch sử phiếu nhập <span class="badge badge-neutral" style="margin-left:4px;">${count}</span></button>
      </div>
      ${state.tab === "create" ? renderCreateTab() : renderHistoryTab()}
    `;
  }

  return {
    title: "Nhập kho",
    subtitle: "Lập phiếu nhập hàng hóa, quy đổi đơn vị kg/g & lít/ml, theo dõi chi phí nhập hàng",
    render,
    openPickDropdown,
    closePickDropdown,
    onSearchPickInput,
    addItemRow,
    handleQuickPickEnter,
    updateRow,
    removeRow,
    clearForm,
    submitReceipt,
    viewReceiptDetail,
    exportHistoryExcel,
    setTab(t) { state.tab = t; render(); },
    setSearchPick(v) { state.searchPick = v; Utils.preserveFocus(render); },
    setField(k, v) { state[k] = v; },
    setHistFilter(k, v) { state[k] = v; Utils.preserveFocus(render); }
  };
})();
