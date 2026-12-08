/* ==========================================================================
   INVOICES.JS - TRANG QUẢN LÍ HÓA ĐƠN
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.invoices = (function () {
  const state = {
    search: "",
    dateFrom: "",
    dateTo: "",
    payment: "Tất cả",
    status: "Tất cả"
  };

  function getFiltered() {
    const list = Store.getInvoices();
    const q = state.search.trim().toLowerCase();
    return list.filter((inv) => {
      if (!Utils.matchesQuery(`${inv.code || ""} ${inv.customerNote || ""}`, state.search)) return false;
      if (state.dateFrom && inv.dateKey < state.dateFrom) return false;
      if (state.dateTo && inv.dateKey > state.dateTo) return false;
      if (state.payment !== "Tất cả" && inv.paymentMethod !== state.payment) return false;
      if (state.status !== "Tất cả" && inv.status !== state.status) return false;
      return true;
    });
  }

  function viewDetail(id) {
    const inv = Store.getInvoices().find((i) => i.id === id);
    if (!inv) return;

    const rows = (inv.items || []).map((it) => `
      <tr>
        <td>
          <div class="font-bold">${Utils.escapeHtml(it.name)}</div>
          ${it.note ? `<div class="text-muted" style="font-size:12px;">Ghi chú: ${Utils.escapeHtml(it.note)}</div>` : ""}
        </td>
        <td class="text-center">${it.qty}</td>
        <td class="text-right">${Utils.formatMoney(it.price)}</td>
        <td class="text-right font-bold">${Utils.formatMoney(it.price * it.qty)}</td>
      </tr>
    `).join("");

    App.openModal({
      title: `Chi tiết hóa đơn ${inv.code}`,
      large: true,
      body: `
        <div class="form-grid" style="margin-bottom:14px;background:var(--bg-subtle);padding:12px;border-radius:10px;">
          <div><strong>Thời gian:</strong> ${Utils.formatDateTime(inv.createdAt)}</div>
          <div><strong>Trạng thái:</strong> <span class="badge ${inv.status === "Đã hủy" ? "badge-danger" : "badge-success"}">${Utils.escapeHtml(inv.status)}</span></div>
          <div><strong>Hình thức:</strong> ${Utils.escapeHtml(inv.orderType)}</div>
          <div><strong>Thanh toán:</strong> ${Utils.escapeHtml(inv.paymentMethod)}</div>
          ${inv.customerNote ? `<div class="form-group full"><strong>Khách / Ghi chú:</strong> ${Utils.escapeHtml(inv.customerNote)}</div>` : ""}
          ${inv.cancelReason ? `<div class="form-group full text-danger"><strong>Lý do hủy:</strong> ${Utils.escapeHtml(inv.cancelReason)}</div>` : ""}
        </div>

        <table class="data-table" style="margin-bottom:14px;">
          <thead><tr><th>Món</th><th class="text-center">SL</th><th class="text-right">Đơn giá</th><th class="text-right">Thành tiền</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>

        <div style="max-width:300px;margin-left:auto;">
          <div class="summary-line"><span>Tạm tính:</span><span>${Utils.formatMoney(inv.subtotal)}</span></div>
          <div class="summary-line"><span>Giảm giá:</span><span>-${Utils.formatMoney(inv.discount || 0)}</span></div>
          <div class="summary-line"><span>Phí giao:</span><span>${Utils.formatMoney(inv.shippingFee || 0)}</span></div>
          <div class="summary-total"><span>Tổng cộng:</span><span>${Utils.formatMoney(inv.total)}</span></div>
        </div>
        ${Array.isArray(inv.stockDeducted) && inv.stockDeducted.length ? `
          <div style="margin-top:14px;padding:10px 12px;border-radius:8px;background:#f8fafc;border:1px solid var(--border);font-size:12.5px;">
            <div class="font-bold" style="margin-bottom:4px;">📦 Nguyên liệu đã trừ từ kho theo công thức${inv.stockRestored ? " (Đã hoàn kho khi hủy)" : ""}:</div>
            ${inv.stockDeducted.map((d) => `
              <div>• <strong>${Utils.escapeHtml(d.invName)}</strong>: −${Utils.formatQty(d.deductInInvUnit)} ${Utils.escapeHtml(d.invUnit)} <span class="text-muted">(${Utils.escapeHtml(d.recipeSummary || "")})</span></div>
            `).join("")}
          </div>
        ` : ""}
      `,
      footer: `
        ${inv.status !== "Đã hủy" ? `<button class="btn btn-danger" onclick="AppPages.invoices.cancelInvoice('${inv.id}')">Hủy hóa đơn</button>` : ""}
        <button class="btn btn-primary" onclick="App.closeModal()">Đóng</button>
      `
    });
  }

  function cancelInvoice(id) {
    const reason = prompt("Nhập lý do hủy hóa đơn:");
    if (reason === null) return;
    const list = Store.getInvoices();
    const target = list.find((i) => i.id === id);
    if (!target) return;
    target.status = "Đã hủy";
    target.cancelReason = reason.trim() || "Không ghi lý do";
    let restoredMsg = "";
    if (!target.stockRestored && Array.isArray(target.stockDeducted) && target.stockDeducted.length) {
      if (confirm("Hóa đơn này đã trừ nguyên liệu trong kho theo công thức. Bạn có muốn HOÀN LẠI nguyên liệu vào kho không?")) {
        const cnt = Store.restoreInventoryForInvoice(target);
        target.stockRestored = true;
        restoredMsg = ` (đã hoàn ${cnt} nguyên liệu về kho)`;
      }
    }
    Store.saveInvoices(list);
    App.closeModal();
    Utils.toast(`Đã hủy hóa đơn ${target.code}${restoredMsg}`, "warning");
    render();
  }

  function deleteInvoice(id) {
    if (!confirm("Xóa vĩnh viễn hóa đơn này khỏi lịch sử?")) return;
    const list = Store.getInvoices().filter((i) => i.id !== id);
    Store.saveInvoices(list);
    Utils.toast("Đã xóa hóa đơn", "success");
    render();
  }

  function render() {
    const all = Store.getInvoices();
    const filtered = getFiltered();
    const validTotal = filtered.filter((i) => i.status !== "Đã hủy").reduce((s, i) => s + (Number(i.total) || 0), 0);

    document.getElementById("main-content").innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <input id="bill-search-input" class="input" style="width:210px;" placeholder="🔍 Mã HĐ hoặc ghi chú..." value="${Utils.escapeHtml(state.search)}" oninput="AppPages.invoices.setFilter('search', this.value)" />
            <input type="date" class="input" style="width:auto;" value="${state.dateFrom}" onchange="AppPages.invoices.setFilter('dateFrom', this.value)" title="Từ ngày" />
            <input type="date" class="input" style="width:auto;" value="${state.dateTo}" onchange="AppPages.invoices.setFilter('dateTo', this.value)" title="Đến ngày" />
            <select class="select filter-select" onchange="AppPages.invoices.setFilter('payment', this.value)" title="Lọc phương thức thanh toán">
              ${["Tất cả", "Tiền mặt", "Chuyển khoản", "Thẻ/Ví"].map((p) => `<option value="${p}" ${state.payment === p ? "selected" : ""}>Thanh toán: ${p}</option>`).join("")}
            </select>
            <select class="select filter-select" onchange="AppPages.invoices.setFilter('status', this.value)" title="Lọc trạng thái hóa đơn">
              ${["Tất cả", "Hoàn thành", "Đã hủy"].map((st) => `<option value="${st}" ${state.status === st ? "selected" : ""}>Trạng thái: ${st}</option>`).join("")}
            </select>
          </div>
          <div class="toolbar-group">
            <span class="badge badge-info">${filtered.length} hóa đơn</span>
            <span class="badge badge-success">Tổng hợp lệ: ${Utils.formatMoney(validTotal)}</span>
          </div>
        </div>
      </div>

      ${all.length === 0
        ? `<div class="empty-state">
            <div class="empty-icon">🗂️</div>
            <div class="empty-title">Chưa có hóa đơn nào</div>
            <div class="empty-desc">Khi bạn thanh toán đơn hàng tại quầy bán hàng, hóa đơn sẽ tự động lưu tại đây.</div>
            <button class="btn btn-primary" onclick="App.navigate('pos')">Đi tới trang bán hàng</button>
          </div>`
        : `<div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Mã HĐ</th>
                    <th>Thời gian</th>
                    <th>Hình thức</th>
                    <th>Thanh toán</th>
                    <th>Số món</th>
                    <th class="text-right">Tổng tiền</th>
                    <th>Trạng thái</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.length === 0
                    ? `<tr><td colspan="8" class="text-center text-muted" style="padding:28px;">Không tìm thấy hóa đơn theo bộ lọc.</td></tr>`
                    : filtered.map((inv) => `
                      <tr>
                        <td class="font-bold">${Utils.escapeHtml(inv.code)}</td>
                        <td>${Utils.formatDateTime(inv.createdAt)}</td>
                        <td>${Utils.escapeHtml(inv.orderType)}</td>
                        <td>${Utils.escapeHtml(inv.paymentMethod)}</td>
                        <td>${(inv.items || []).reduce((s, x) => s + x.qty, 0)} món</td>
                        <td class="text-right font-bold">${Utils.formatMoney(inv.total)}</td>
                        <td><span class="badge ${inv.status === "Đã hủy" ? "badge-danger" : "badge-success"}">${Utils.escapeHtml(inv.status)}</span></td>
                        <td class="text-right" style="white-space:nowrap;">
                          <button class="btn btn-outline btn-sm" onclick="AppPages.invoices.viewDetail('${inv.id}')">Xem</button>
                          <button class="btn btn-outline btn-sm text-danger" onclick="AppPages.invoices.deleteInvoice('${inv.id}')">Xóa</button>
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

  return {
    title: "Quản lí hóa đơn",
    subtitle: "Tra cứu, xem chi tiết hoặc hủy hóa đơn",
    render,
    viewDetail,
    cancelInvoice,
    deleteInvoice,
    setFilter(key, val) {
      state[key] = val;
      Utils.preserveFocus(render);
    }
  };
})();
