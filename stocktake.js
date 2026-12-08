/* ==========================================================================
   STOCKTAKE.JS - TRANG KIỂM KHO, ĐỐI CHIẾU CHÊNH LỆCH & CÂN BẰNG KHO
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.stocktake = (function () {
  const state = {
    tab: "audit", // "audit" | "history"
    groupFilter: "Tất cả",
    search: "",
    onlyCounted: false,
    auditor: "",
    note: "",
    // { [invId]: { actual: "" | string, note: string } }
    drafts: {}
  };

  function generateAuditCode() {
    const d = new Date();
    const ymd = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rand = String(Math.floor(1000 + Math.random() * 9000));
    return `KK${ymd}-${rand}`;
  }

  function getFilteredInventory() {
    const list = Store.getInventory();
    const q = state.search.trim().toLowerCase();
    return list.filter((it) => {
      if (state.groupFilter !== "Tất cả" && it.group !== state.groupFilter) return false;
      if (!Utils.matchesQuery(`${it.name || ""} ${it.code || ""} ${it.group || ""}`, state.search)) return false;
      if (state.onlyCounted) {
        const d = state.drafts[it.id];
        if (!d || d.actual === "" || d.actual === undefined) return false;
      }
      return true;
    });
  }

  function setActual(invId, val) {
    if (!state.drafts[invId]) state.drafts[invId] = { actual: "", note: "" };
    state.drafts[invId].actual = val;
    Utils.preserveFocus(render);
  }

  function setRowNote(invId, val) {
    if (!state.drafts[invId]) state.drafts[invId] = { actual: "", note: "" };
    state.drafts[invId].note = val;
  }

  function fillMatchVisible() {
    const visible = getFilteredInventory();
    visible.forEach((it) => {
      if (!state.drafts[it.id]) state.drafts[it.id] = { actual: "", note: "" };
      state.drafts[it.id].actual = String(it.qty);
    });
    Utils.toast(`Đã điền khớp tồn hệ thống cho ${visible.length} mặt hàng đang hiển thị`, "success");
    render();
  }

  function clearDrafts() {
    state.drafts = {};
    state.note = "";
    render();
  }

  function computeAuditSummary() {
    const invList = Store.getInventory();
    let counted = 0;
    let matched = 0;
    let surplusCount = 0;
    let shortageCount = 0;
    let surplusValue = 0;
    let shortageValue = 0;
    const countedItems = [];

    invList.forEach((it) => {
      const d = state.drafts[it.id];
      if (!d || d.actual === "" || d.actual === undefined) return;
      const actualQty = Math.max(0, Number(d.actual));
      if (isNaN(actualQty)) return;

      const systemQty = Number(it.qty) || 0;
      const diff = +(actualQty - systemQty).toFixed(4);
      const diffValue = Math.round(diff * (Number(it.importPrice) || 0));

      counted++;
      if (Math.abs(diff) < 1e-6) {
        matched++;
      } else if (diff > 0) {
        surplusCount++;
        surplusValue += diffValue;
      } else {
        shortageCount++;
        shortageValue += diffValue; // âm
      }

      countedItems.push({
        invId: it.id,
        code: it.code,
        name: it.name,
        group: it.group || "",
        unit: it.unit,
        systemQty,
        actualQty,
        diff,
        importPrice: Number(it.importPrice) || 0,
        diffValue,
        note: (d.note || "").trim()
      });
    });

    return {
      counted,
      matched,
      surplusCount,
      shortageCount,
      surplusValue,
      shortageValue,
      netValue: surplusValue + shortageValue,
      countedItems
    };
  }

  function submitAudit() {
    const summary = computeAuditSummary();
    if (!summary.counted) {
      Utils.toast("Bạn chưa nhập số lượng thực kiểm cho mặt hàng nào!", "warning");
      return;
    }

    const changedCount = summary.surplusCount + summary.shortageCount;
    const confirmMsg = changedCount > 0
      ? `Xác nhận cân bằng tồn kho cho ${summary.counted} mặt hàng (trong đó có ${changedCount} mặt hàng bị lệch sẽ được cập nhật về số thực kiểm)?`
      : `Xác nhận lưu biên bản kiểm kho cho ${summary.counted} mặt hàng (tất cả đều khớp 100%)?`;
    if (!confirm(confirmMsg)) return;

    const code = generateAuditCode();
    const inventory = Store.getInventory();
    const invMap = new Map(inventory.map((i) => [i.id, i]));

    summary.countedItems.forEach((ci) => {
      const inv = invMap.get(ci.invId);
      if (!inv) return;
      if (Math.abs(ci.diff) >= 1e-6) {
        inv.qty = ci.actualQty;
        inv.updatedAt = new Date().toISOString();
        Store.addStockLog({
          itemCode: inv.code,
          itemName: inv.name,
          type: "Kiểm kê",
          delta: ci.diff,
          afterQty: ci.actualQty,
          unit: inv.unit,
          note: `Phiếu ${code}${ci.note ? ` - ${ci.note}` : ""}${state.auditor.trim() ? ` (${state.auditor.trim()})` : ""}`
        });
      }
    });

    Store.saveInventory(inventory);

    const audit = {
      id: Utils.generateId("KK"),
      code,
      createdAt: new Date().toISOString(),
      dateKey: Utils.todayKey(),
      auditor: state.auditor.trim(),
      note: state.note.trim(),
      countedCount: summary.counted,
      matchedCount: summary.matched,
      surplusCount: summary.surplusCount,
      shortageCount: summary.shortageCount,
      netValue: summary.netValue,
      items: summary.countedItems
    };

    Store.addStocktake(audit);
    Utils.toast(`Đã cân bằng kho & lưu phiếu kiểm ${code}`, "success");
    clearDrafts();
  }

  function viewAuditDetail(id) {
    const audit = Store.getStocktakes().find((a) => a.id === id);
    if (!audit) return;

    App.openModal({
      title: `Biên bản kiểm kho ${audit.code}`,
      large: true,
      body: `
        <div class="form-grid" style="margin-bottom:14px;background:var(--bg-subtle);padding:12px;border-radius:10px;">
          <div><strong>Thời gian:</strong> ${Utils.formatDateTime(audit.createdAt)}</div>
          <div><strong>Người kiểm:</strong> ${Utils.escapeHtml(audit.auditor || "—")}</div>
          <div><strong>Đã kiểm:</strong> ${audit.countedCount} mặt hàng (Khớp: ${audit.matchedCount})</div>
          <div><strong>Chênh lệch giá trị:</strong> <strong class="${audit.netValue < 0 ? "text-danger" : "text-success"}">${audit.netValue >= 0 ? "+" : ""}${Utils.formatMoney(audit.netValue)}</strong></div>
          ${audit.note ? `<div class="form-group full"><strong>Ghi chú:</strong> ${Utils.escapeHtml(audit.note)}</div>` : ""}
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Hàng hóa</th>
                <th class="text-right">Tồn hệ thống</th>
                <th class="text-right">Thực kiểm</th>
                <th class="text-right">Chênh lệch</th>
                <th class="text-right">Giá trị lệch</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              ${(audit.items || []).map((it) => `
                <tr>
                  <td class="font-bold">${Utils.escapeHtml(it.name)}</td>
                  <td class="text-right">${Utils.formatQty(it.systemQty)} ${Utils.escapeHtml(it.unit)}</td>
                  <td class="text-right font-bold">${Utils.formatQty(it.actualQty)} ${Utils.escapeHtml(it.unit)}</td>
                  <td class="text-right font-bold ${it.diff < 0 ? "text-danger" : it.diff > 0 ? "text-success" : "text-muted"}">
                    ${it.diff > 0 ? "+" : ""}${Utils.formatQty(it.diff)} ${Utils.escapeHtml(it.unit)}
                  </td>
                  <td class="text-right ${it.diffValue < 0 ? "text-danger" : ""}">${it.diffValue > 0 ? "+" : ""}${Utils.formatMoney(it.diffValue)}</td>
                  <td class="text-muted">${Utils.escapeHtml(it.note || "")}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `,
      footer: `
        <button class="btn btn-outline" onclick="AppPages.stocktake.exportSingleExcel('${audit.id}')">📥 Xuất Excel</button>
        <button class="btn btn-primary" onclick="App.closeModal()">Đóng</button>
      `
    });
  }

  function exportSingleExcel(id) {
    if (typeof XLSX === "undefined") {
      Utils.toast("Không tải được thư viện Excel (kiểm tra kết nối mạng)", "error");
      return;
    }
    const audit = Store.getStocktakes().find((a) => a.id === id);
    if (!audit) return;
    const wb = XLSX.utils.book_new();
    const rows = (audit.items || []).map((it, idx) => ({
      STT: idx + 1,
      MaHang: it.code,
      TenHang: it.name,
      NhomHang: it.group,
      DonVi: it.unit,
      TonHeThong: it.systemQty,
      ThucKiem: it.actualQty,
      ChenhLech: it.diff,
      GiaTriLech: it.diffValue,
      GhiChu: it.note || ""
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [{ wch: 5 }, { wch: 10 }, { wch: 24 }, { wch: 18 }, { wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, ws, "BienBanKiemKho");
    XLSX.writeFile(wb, `KiemKho_${audit.code}.xlsx`);
    Utils.toast(`Đã xuất file KiemKho_${audit.code}.xlsx`, "success");
  }

  function renderAuditTab() {
    const allInv = Store.getInventory();
    if (!allInv.length) {
      return `
        <div class="empty-state">
          <div class="empty-icon">📋</div>
          <div class="empty-title">Kho hàng đang trống</div>
          <div class="empty-desc">Hãy thêm hàng hóa / nguyên liệu vào kho trước khi tiến hành kiểm kho.</div>
          <button class="btn btn-primary" onclick="App.navigate('inventory')">📦 Đi tới trang Hàng hóa</button>
        </div>
      `;
    }

    const s = Store.getSettings();
    const groups = ["Tất cả", ...new Set([...s.inventoryGroups, ...allInv.map((i) => i.group).filter(Boolean)])];
    const visible = getFilteredInventory();
    const summary = computeAuditSummary();

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label"><span>Đã nhập kiểm</span><span>📋</span></div>
          <div class="kpi-value">${summary.counted} / ${allInv.length}</div>
          <div class="kpi-sub">Khớp số liệu: ${summary.matched} mã</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Lệch thừa (+)</span><span>📈</span></div>
          <div class="kpi-value text-success">${summary.surplusCount} mã</div>
          <div class="kpi-sub">+${Utils.formatMoney(summary.surplusValue)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Lệch thiếu (−)</span><span>📉</span></div>
          <div class="kpi-value text-danger">${summary.shortageCount} mã</div>
          <div class="kpi-sub">${Utils.formatMoney(summary.shortageValue)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Tổng giá trị lệch</span><span>⚖️</span></div>
          <div class="kpi-value ${summary.netValue < 0 ? "text-danger" : "text-success"}">${summary.netValue >= 0 ? "+" : ""}${Utils.formatMoney(summary.netValue)}</div>
          <div class="kpi-sub">Tính theo giá nhập trong kho</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <div class="form-grid" style="margin-bottom:12px;">
          <div class="form-group">
            <label class="form-label">Người kiểm kho / Ca kiểm</label>
            <input id="st-auditor" class="input" placeholder="VD: Nhân viên ca tối, Quản lí..." value="${Utils.escapeHtml(state.auditor)}" oninput="AppPages.stocktake.setField('auditor', this.value)" />
          </div>
          <div class="form-group">
            <label class="form-label">Ghi chú đợt kiểm kho</label>
            <input id="st-note" class="input" placeholder="VD: Kiểm kho định kỳ Chủ nhật..." value="${Utils.escapeHtml(state.note)}" oninput="AppPages.stocktake.setField('note', this.value)" />
          </div>
        </div>

        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <input id="st-search" class="input" style="width:210px;" placeholder="🔍 Tìm tên hoặc mã hàng..." value="${Utils.escapeHtml(state.search)}" oninput="AppPages.stocktake.setSearch(this.value)" />
            <select class="select filter-select" onchange="AppPages.stocktake.setGroup(this.value)" title="Lọc theo nhóm hàng">
              ${groups.map((g) => `
                <option value="${Utils.escapeHtml(g)}" ${state.groupFilter === g ? "selected" : ""}>Nhóm: ${Utils.escapeHtml(g)}</option>
              `).join("")}
            </select>
            <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;">
              <input type="checkbox" ${state.onlyCounted ? "checked" : ""} onchange="AppPages.stocktake.setOnlyCounted(this.checked)" />
              Chỉ hiện mã đã nhập kiểm
            </label>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-outline btn-sm" onclick="AppPages.stocktake.fillMatchVisible()">✓ Điền khớp nhanh tất cả</button>
            <button class="btn btn-outline btn-sm" onclick="AppPages.stocktake.clearDrafts()">Xóa trắng</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Hàng hóa</th>
                <th>Nhóm</th>
                <th class="text-right">Tồn hệ thống</th>
                <th style="width:130px;">Thực tế đếm</th>
                <th class="text-right">Chênh lệch</th>
                <th class="text-right">Giá trị lệch</th>
                <th style="width:180px;">Lý do / Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              ${visible.length === 0
                ? `<tr><td colspan="7" class="text-center text-muted" style="padding:28px;">Không có mặt hàng nào khớp bộ lọc.</td></tr>`
                : visible.map((it) => {
                  const d = state.drafts[it.id] || { actual: "", note: "" };
                  const hasVal = d.actual !== "" && d.actual !== undefined;
                  const diff = hasVal ? +(Math.max(0, Number(d.actual) || 0) - (Number(it.qty) || 0)).toFixed(4) : null;
                  const diffVal = diff !== null ? Math.round(diff * (Number(it.importPrice) || 0)) : null;

                  return `
                    <tr>
                      <td>
                        <div class="font-bold">${Utils.escapeHtml(it.name)}</div>
                        <div class="text-muted" style="font-size:11.5px;">Mã: ${Utils.escapeHtml(it.code)}</div>
                      </td>
                      <td><span class="badge badge-neutral">${Utils.escapeHtml(it.group || "")}</span></td>
                      <td class="text-right font-bold">${Utils.formatQty(it.qty)} ${Utils.escapeHtml(it.unit)}</td>
                      <td>
                        <input id="st-act-${it.id}" type="number" min="0" step="any" class="input" placeholder="Nhập SL..." value="${Utils.escapeHtml(d.actual)}" oninput="AppPages.stocktake.setActual('${it.id}', this.value)" />
                      </td>
                      <td class="text-right font-bold ${diff === null ? "text-muted" : diff < 0 ? "text-danger" : diff > 0 ? "text-success" : "text-muted"}">
                        ${diff === null ? "—" : (diff === 0 ? "Khớp (0)" : `${diff > 0 ? "+" : ""}${Utils.formatQty(diff)} ${Utils.escapeHtml(it.unit)}`)}
                      </td>
                      <td class="text-right ${diffVal !== null && diffVal < 0 ? "text-danger" : ""}">
                        ${diffVal === null ? "—" : `${diffVal > 0 ? "+" : ""}${Utils.formatMoney(diffVal)}`}
                      </td>
                      <td>
                        <input class="input" style="padding:6px 8px;font-size:12.5px;" placeholder="Hư, đổ, hết hạn..." value="${Utils.escapeHtml(d.note || "")}" oninput="AppPages.stocktake.setRowNote('${it.id}', this.value)" />
                      </td>
                    </tr>
                  `;
                }).join("")}
            </tbody>
          </table>
        </div>

        <div class="toolbar" style="margin-top:16px;margin-bottom:0;padding-top:14px;border-top:1px solid var(--border);">
          <div class="text-muted" style="font-size:12.5px;">
            Chỉ những mặt hàng bạn <strong>đã nhập số thực tế</strong> mới được ghi vào biên bản và cân bằng kho.
          </div>
          <div class="toolbar-group">
            <button class="btn btn-primary btn-lg" onclick="AppPages.stocktake.submitAudit()" ${!summary.counted ? "disabled" : ""}>✓ Hoàn thành & Cân bằng kho</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderHistoryTab() {
    const list = Store.getStocktakes();
    return `
      ${list.length === 0
        ? `<div class="empty-state">
            <div class="empty-icon">🗂️</div>
            <div class="empty-title">Chưa có phiếu kiểm kho nào</div>
            <div class="empty-desc">Sau khi cân bằng kho, toàn bộ biên bản kiểm kê sẽ lưu tại đây để đối soát về sau.</div>
            <button class="btn btn-primary" onclick="AppPages.stocktake.setTab('audit')">+ Bắt đầu kiểm kho</button>
          </div>`
        : `<div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Mã phiếu</th>
                    <th>Thời gian</th>
                    <th>Người kiểm</th>
                    <th class="text-center">Đã kiểm</th>
                    <th class="text-center">Mã lệch</th>
                    <th class="text-right">Giá trị lệch</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${list.map((a) => `
                    <tr>
                      <td class="font-bold">${Utils.escapeHtml(a.code)}</td>
                      <td>${Utils.formatDateTime(a.createdAt)}</td>
                      <td>${Utils.escapeHtml(a.auditor || "—")}</td>
                      <td class="text-center">${a.countedCount} mã</td>
                      <td class="text-center">
                        <span class="badge ${(a.surplusCount + a.shortageCount) > 0 ? "badge-warning" : "badge-success"}">
                          ${a.surplusCount + a.shortageCount} mã
                        </span>
                      </td>
                      <td class="text-right font-bold ${a.netValue < 0 ? "text-danger" : "text-success"}">
                        ${a.netValue >= 0 ? "+" : ""}${Utils.formatMoney(a.netValue)}
                      </td>
                      <td class="text-right" style="white-space:nowrap;">
                        <button class="btn btn-outline btn-sm" onclick="AppPages.stocktake.viewAuditDetail('${a.id}')">Xem</button>
                        <button class="btn btn-outline btn-sm" onclick="AppPages.stocktake.exportSingleExcel('${a.id}')">📥</button>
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
    const count = Store.getStocktakes().length;
    document.getElementById("main-content").innerHTML = `
      <div class="pos-subtabs">
        <button class="pos-subtab ${state.tab === "audit" ? "active" : ""}" onclick="AppPages.stocktake.setTab('audit')">📋 Phiếu kiểm kho</button>
        <button class="pos-subtab ${state.tab === "history" ? "active" : ""}" onclick="AppPages.stocktake.setTab('history')">🗂️ Lịch sử kiểm kho <span class="badge badge-neutral" style="margin-left:4px;">${count}</span></button>
      </div>
      ${state.tab === "audit" ? renderAuditTab() : renderHistoryTab()}
    `;
  }

  return {
    title: "Kiểm kho",
    subtitle: "Đối chiếu tồn thực tế với tồn hệ thống, tính chênh lệch thất thoát & cân bằng kho",
    render,
    setActual,
    setRowNote,
    fillMatchVisible,
    clearDrafts,
    submitAudit,
    viewAuditDetail,
    exportSingleExcel,
    setTab(t) { state.tab = t; render(); },
    setGroup(g) { state.groupFilter = g; render(); },
    setSearch(v) { state.search = v; Utils.preserveFocus(render); },
    setOnlyCounted(v) { state.onlyCounted = v; render(); },
    setField(k, v) { state[k] = v; }
  };
})();
