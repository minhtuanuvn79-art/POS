/* ==========================================================================
   POS.JS - TRANG BÁN HÀNG TÍCH HỢP SƠ ĐỒ BÀN, LƯỚT NGANG ĐỔI NHÓM & BÁO CÁO NGÀY
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.pos = (function () {
  const state = {
    subView: "sell", // "sell" | "tables" | "eod"
    search: "",
    category: "Tất cả",
    swipeAnim: "", // "left" | "right" | ""
    // Bàn đang chọn phục vụ (null = đơn lẻ/mang về không gắn bàn)
    activeTableId: null,
    // Sơ đồ bàn filter
    tableAreaFilter: "Tất cả",
    tableStatusFilter: "Tất cả", // Tất cả | Đang có khách | Bàn trống
    // Giỏ hàng hiện tại
    cart: [], // { menuId, code, name, price, cost, qty, note, served }
    orderType: "Tại quán",
    paymentMethod: "Tiền mặt",
    discount: 0,
    shippingFee: 0,
    cashReceived: "",
    customerNote: "",
    // Báo cáo cuối ngày
    reportDate: Utils.todayKey(),
    shiftFloat: null,
    actualCashCounted: ""
  };

  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeTracking = false;

  function getCategoriesList() {
    const settings = Store.getSettings();
    const menu = Store.getMenu();
    return ["Tất cả", ...new Set([...settings.categories, ...menu.map((m) => m.category).filter(Boolean)])];
  }

  function getFilteredMenu() {
    const menu = Store.getMenu();
    return menu.filter((item) => {
      const matchCat = state.category === "Tất cả" || item.category === state.category;
      const matchText = Utils.matchesQuery(`${item.name || ""} ${item.code || ""} ${item.category || ""}`, state.search);
      return matchCat && matchText;
    });
  }

  function getActiveTableObj() {
    if (!state.activeTableId) return null;
    return Store.getTables().find((t) => t.id === state.activeTableId) || null;
  }

  // Đồng bộ giỏ hàng hiện tại vào đơn tạm của bàn đang chọn
  function syncActiveTableOrder() {
    if (!state.activeTableId) return;
    if (!state.cart.length) {
      Store.clearTableOrder(state.activeTableId);
      return;
    }
    const existing = Store.getTableOrder(state.activeTableId);
    Store.setTableOrder(state.activeTableId, {
      tableId: state.activeTableId,
      openedAt: (existing && existing.openedAt) ? existing.openedAt : new Date().toISOString(),
      items: JSON.parse(JSON.stringify(state.cart)),
      discount: Number(state.discount) || 0,
      paymentMethod: state.paymentMethod,
      customerNote: state.customerNote
    });
  }

  function openTableForOrder(tableId) {
    const table = Store.getTables().find((t) => t.id === tableId);
    if (!table) return;
    state.activeTableId = tableId;
    state.orderType = "Tại quán";
    state.shippingFee = 0;
    state.cashReceived = "";

    const existing = Store.getTableOrder(tableId);
    if (existing && Array.isArray(existing.items)) {
      state.cart = JSON.parse(JSON.stringify(existing.items));
      state.discount = Number(existing.discount) || 0;
      state.paymentMethod = existing.paymentMethod || "Tiền mặt";
      state.customerNote = existing.customerNote || "";
    } else {
      state.cart = [];
      state.discount = 0;
      state.paymentMethod = "Tiền mặt";
      state.customerNote = "";
    }

    state.subView = "sell";
    render();
  }

  function switchToWalkIn() {
    state.activeTableId = null;
    state.cart = [];
    state.discount = 0;
    state.cashReceived = "";
    state.customerNote = "";
    state.orderType = "Tại quán";
    state.shippingFee = 0;
    render();
  }

  function toggleTableItemServed(tableId, itemIdx) {
    const order = Store.getTableOrder(tableId);
    if (!order || !order.items || !order.items[itemIdx]) return;
    order.items[itemIdx].served = !order.items[itemIdx].served;
    Store.setTableOrder(tableId, order);

    // Nếu bàn này cũng đang mở trong giỏ hàng thì đồng bộ luôn
    if (state.activeTableId === tableId && state.cart[itemIdx]) {
      state.cart[itemIdx].served = order.items[itemIdx].served;
    }
    render();
  }

  function toggleCartItemServed(idx) {
    if (!state.cart[idx]) return;
    state.cart[idx].served = !state.cart[idx].served;
    syncActiveTableOrder();
    render();
  }

  function openMoveMergeModal(fromTableId) {
    const tables = Store.getTables();
    const fromTable = tables.find((t) => t.id === fromTableId);
    const fromOrder = Store.getTableOrder(fromTableId);
    if (!fromTable || !fromOrder) return;

    const others = tables.filter((t) => t.id !== fromTableId);
    if (!others.length) {
      Utils.toast("Chưa có bàn khác để chuyển hoặc gộp", "warning");
      return;
    }
    const allOrders = Store.getTableOrders();

    App.openModal({
      title: `⇄ Chuyển / Gộp bàn: ${fromTable.name}`,
      body: `
        <div class="text-muted" style="font-size:12.5px;margin-bottom:10px;">
          Chọn bàn đích. Nếu bàn đích đang trống sẽ <strong>chuyển sang</strong>; nếu bàn đích đang có khách sẽ <strong>gộp chung món</strong>.
        </div>
        <div class="form-group">
          <label class="form-label">Chọn bàn đích</label>
          <select id="move-target-table" class="select">
            ${others.map((t) => {
              const busy = allOrders[t.id] && allOrders[t.id].items && allOrders[t.id].items.length > 0;
              return `<option value="${t.id}">${Utils.escapeHtml(t.name)} (${Utils.escapeHtml(t.area || "")}) — ${busy ? "Đang ngồi (sẽ GỘP)" : "Trống (sẽ CHUYỂN)"}</option>`;
            }).join("")}
          </select>
        </div>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AppPages.pos.confirmMoveMerge('${fromTableId}')">Xác nhận</button>
      `
    });
  }

  function confirmMoveMerge(fromTableId) {
    const targetId = document.getElementById("move-target-table").value;
    if (!targetId || targetId === fromTableId) return;

    const tables = Store.getTables();
    const fromTable = tables.find((t) => t.id === fromTableId);
    const toTable = tables.find((t) => t.id === targetId);
    const fromOrder = Store.getTableOrder(fromTableId);
    if (!fromOrder || !toTable) return;

    const toOrder = Store.getTableOrder(targetId);
    if (toOrder && Array.isArray(toOrder.items) && toOrder.items.length) {
      // Gộp món vào bàn đích
      const mergedItems = JSON.parse(JSON.stringify(toOrder.items));
      fromOrder.items.forEach((it) => {
        const same = mergedItems.find((x) => x.menuId === it.menuId && (x.note || "") === (it.note || "") && Boolean(x.served) === Boolean(it.served));
        if (same) same.qty += it.qty;
        else mergedItems.push(JSON.parse(JSON.stringify(it)));
      });
      Store.setTableOrder(targetId, {
        ...toOrder,
        openedAt: toOrder.openedAt < fromOrder.openedAt ? toOrder.openedAt : fromOrder.openedAt,
        items: mergedItems,
        discount: (Number(toOrder.discount) || 0) + (Number(fromOrder.discount) || 0),
        customerNote: [toOrder.customerNote, fromOrder.customerNote].filter(Boolean).join(" | ")
      });
      Utils.toast(`Đã gộp ${fromTable.name} vào ${toTable.name}`, "success");
    } else {
      Store.setTableOrder(targetId, { ...fromOrder, tableId: targetId });
      Utils.toast(`Đã chuyển ${fromTable.name} → ${toTable.name}`, "success");
    }

    Store.clearTableOrder(fromTableId);
    if (state.activeTableId === fromTableId) {
      openTableForOrder(targetId);
    }
    App.closeModal();
    render();
  }

  function clearActiveTableConfirm() {
    const tbl = getActiveTableObj();
    if (!tbl) return;
    if (!confirm(`Trả "${tbl.name}" về trạng thái Trống (xóa đơn tạm chưa thanh toán)?`)) return;
    Store.clearTableOrder(tbl.id);
    state.cart = [];
    state.discount = 0;
    state.cashReceived = "";
    state.customerNote = "";
    Utils.toast(`Đã trả ${tbl.name} về trạng thái trống`, "default");
    render();
  }

  function calcCartTotals() {
    const subtotal = state.cart.reduce((sum, i) => sum + i.price * i.qty, 0);
    const discount = Math.min(subtotal, Math.max(0, Number(state.discount) || 0));
    const shipping = state.orderType === "Giao hàng" ? Math.max(0, Number(state.shippingFee) || 0) : 0;
    const total = Math.max(0, subtotal - discount + shipping);
    const cashGiven = Number(state.cashReceived) || 0;
    const change = state.paymentMethod === "Tiền mặt" && cashGiven > 0 ? cashGiven - total : 0;
    return { subtotal, discount, shipping, total, cashGiven, change };
  }

  function addToCart(menuId) {
    const item = Store.getMenu().find((m) => m.id === menuId);
    if (!item) return;
    if (item.available === false) {
      Utils.toast("Món này đang tạm hết hàng", "warning");
      return;
    }
    const existing = state.cart.find((c) => c.menuId === menuId && !c.served && !c.note);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        menuId: item.id,
        code: item.code || "",
        name: item.name,
        price: Number(item.price) || 0,
        cost: Number(item.cost) || 0,
        qty: 1,
        note: "",
        served: false
      });
    }
    syncActiveTableOrder();
    render();
  }

  function updateQty(index, delta) {
    if (!state.cart[index]) return;
    state.cart[index].qty += delta;
    if (state.cart[index].qty <= 0) {
      state.cart.splice(index, 1);
    }
    syncActiveTableOrder();
    render();
  }

  function clearCart() {
    if (state.activeTableId) {
      clearActiveTableConfirm();
      return;
    }
    state.cart = [];
    state.discount = 0;
    state.cashReceived = "";
    state.customerNote = "";
    if (state.orderType !== "Giao hàng") state.shippingFee = 0;
    render();
  }

  function checkout() {
    if (!state.cart.length) {
      Utils.toast("Giỏ hàng đang trống!", "warning");
      return;
    }
    const { subtotal, discount, shipping, total, cashGiven, change } = calcCartTotals();
    const totalCost = state.cart.reduce((s, i) => s + (Number(i.cost) || 0) * i.qty, 0);

    const invoiceCode = Utils.generateInvoiceCode();
    const stockResult = Store.deductInventoryForOrder(state.cart, invoiceCode);
    const activeTable = getActiveTableObj();
    const noteParts = [];
    if (activeTable) noteParts.push(activeTable.name);
    if (state.customerNote.trim()) noteParts.push(state.customerNote.trim());

    const invoice = {
      id: Utils.generateId("INV"),
      code: invoiceCode,
      createdAt: new Date().toISOString(),
      dateKey: Utils.todayKey(),
      status: "Hoàn thành",
      orderType: activeTable ? "Tại quán" : state.orderType,
      tableName: activeTable ? activeTable.name : "",
      paymentMethod: state.paymentMethod,
      items: JSON.parse(JSON.stringify(state.cart)),
      subtotal,
      discount,
      shippingFee: shipping,
      total,
      totalCost,
      cashReceived: state.paymentMethod === "Tiền mặt" ? (cashGiven || total) : total,
      change: state.paymentMethod === "Tiền mặt" ? Math.max(0, change) : 0,
      customerNote: noteParts.join(" - "),
      stockDeducted: stockResult.deducted
    };

    Store.addInvoice(invoice);

    if (activeTable) {
      Store.clearTableOrder(activeTable.id);
      state.activeTableId = null;
    }

    state.cart = [];
    state.discount = 0;
    state.cashReceived = "";
    state.customerNote = "";
    if (state.orderType !== "Giao hàng") state.shippingFee = 0;

    const deductMsg = stockResult.deducted.length
      ? ` • Đã trừ ${stockResult.deducted.length} NL trong kho`
      : "";
    Utils.toast(`Đã thanh toán ${activeTable ? activeTable.name + " - " : ""}${invoice.code} (${Utils.formatMoney(total)})${deductMsg}`, "success");
    if (stockResult.shortages.length) {
      setTimeout(() => {
        Utils.toast(`⚠️ Kho sắp hết: ${stockResult.shortages.slice(0, 3).join(", ")}`, "warning");
      }, 400);
    }
    render();
  }

  function openQrModal() {
    const { total } = calcCartTotals();
    if (total <= 0) {
      Utils.toast("Chưa có món trong giỏ để tạo mã QR", "warning");
      return;
    }
    const s = Store.getSettings();
    const qrUrl = Utils.buildVietQRUrl(s, total, `Thanh toan ${s.storeName}`);
    if (!qrUrl) {
      Utils.toast("Hãy vào Cài đặt để nhập số tài khoản ngân hàng trước", "warning");
      return;
    }
    App.openModal({
      title: "Mã QR Chuyển khoản nhanh",
      body: `
        <div class="text-center">
          <div style="font-size:18px;font-weight:800;color:var(--primary);margin-bottom:8px;">
            ${Utils.formatMoney(total)}
          </div>
          <img src="${qrUrl}" alt="VietQR" style="max-width:280px;width:100%;border-radius:12px;border:1px solid var(--border);" />
          <div class="text-muted" style="margin-top:8px;font-size:12.5px;">
            ${Utils.escapeHtml(s.bankId)} - ${Utils.escapeHtml(s.bankAccount)} (${Utils.escapeHtml(s.bankOwner)})
          </div>
        </div>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Đóng</button>
        <button class="btn btn-success" onclick="App.closeModal(); AppPages.pos.checkout()">Xác nhận đã nhận tiền</button>
      `
    });
  }

  // =========================================================================
  // LƯỚT NGANG ĐỔI NHÓM MÓN TRÊN ĐIỆN THOẠI (SWIPE GESTURE)
  // =========================================================================
  function stepCategory(direction) {
    const categories = getCategoriesList();
    if (categories.length <= 1) return;
    const idx = categories.indexOf(state.category);
    const cur = idx === -1 ? 0 : idx;
    const nextIdx = (cur + direction + categories.length) % categories.length;
    state.category = categories[nextIdx];
    state.swipeAnim = direction > 0 ? "left" : "right";
    render();
    setTimeout(() => { state.swipeAnim = ""; }, 260);
  }

  function bindMenuSwipeEvents() {
    const zone = document.getElementById("pos-swipe-zone");
    if (!zone) return;

    zone.addEventListener("touchstart", (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (["input", "select", "textarea"].includes(tag)) return;
      swipeStartX = e.touches[0].clientX;
      swipeStartY = e.touches[0].clientY;
      swipeTracking = true;
    }, { passive: true });

    zone.addEventListener("touchend", (e) => {
      if (!swipeTracking || !e.changedTouches || !e.changedTouches.length) return;
      swipeTracking = false;
      const dx = e.changedTouches[0].clientX - swipeStartX;
      const dy = e.changedTouches[0].clientY - swipeStartY;

      // Chỉ kích hoạt khi vuốt ngang rõ rệt (tránh nhầm với cuộn dọc)
      if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        if (dx < 0) {
          stepCategory(1);  // Lướt sang trái -> nhóm tiếp theo
        } else {
          stepCategory(-1); // Lướt sang phải -> nhóm trước đó
        }
      }
    }, { passive: true });
  }

  function reloadActiveTableFromStore(changedTableId = null) {
    if (state.activeTableId && (!changedTableId || state.activeTableId === changedTableId)) {
      const existing = Store.getTableOrder(state.activeTableId);
      if (existing && Array.isArray(existing.items)) {
        state.cart = JSON.parse(JSON.stringify(existing.items));
        state.discount = Number(existing.discount) || 0;
        state.customerNote = existing.customerNote || "";
      } else {
        state.cart = [];
      }
    }
    if (window.App && window.App.getCurrentPage && window.App.getCurrentPage() === "pos") {
      render();
    }
  }

  function refreshTableTimers() {
    document.querySelectorAll("[data-opened-at]").forEach((el) => {
      const iso = el.getAttribute("data-opened-at");
      if (iso) el.textContent = Utils.formatElapsedTime(iso);
    });
  }

  // =========================================================================
  // LOGIC BÁO CÁO CUỐI NGÀY (TÍCH HỢP NGAY TRONG TRANG BÁN HÀNG)
  // =========================================================================
  function getDailyStats(dateKey) {
    const allInvoices = Store.getInvoices().filter((inv) => inv.dateKey === dateKey);
    const completed = allInvoices.filter((inv) => inv.status !== "Đã hủy");
    const cancelled = allInvoices.filter((inv) => inv.status === "Đã hủy");

    let revenue = 0;
    let totalCost = 0;
    let totalDiscount = 0;
    let totalItems = 0;
    const byPayment = { "Tiền mặt": 0, "Chuyển khoản": 0, "Thẻ/Ví": 0 };
    const byOrderType = { "Tại quán": 0, "Mang về": 0, "Giao hàng": 0 };
    const itemMap = {};

    completed.forEach((inv) => {
      revenue += Number(inv.total) || 0;
      totalCost += Number(inv.totalCost) || 0;
      totalDiscount += Number(inv.discount) || 0;
      byPayment[inv.paymentMethod] = (byPayment[inv.paymentMethod] || 0) + (Number(inv.total) || 0);
      byOrderType[inv.orderType] = (byOrderType[inv.orderType] || 0) + 1;

      (inv.items || []).forEach((it) => {
        totalItems += Number(it.qty) || 0;
        const key = it.name;
        if (!itemMap[key]) itemMap[key] = { name: it.name, qty: 0, revenue: 0 };
        itemMap[key].qty += Number(it.qty) || 0;
        itemMap[key].revenue += (Number(it.price) || 0) * (Number(it.qty) || 0);
      });
    });

    const itemList = Object.values(itemMap).sort((a, b) => b.qty - a.qty);
    return {
      dateKey,
      completed,
      cancelled,
      revenue,
      totalCost,
      profit: revenue - totalCost,
      totalDiscount,
      totalItems,
      avgOrder: completed.length ? Math.round(revenue / completed.length) : 0,
      byPayment,
      byOrderType,
      itemList
    };
  }

  function exportDailyReportExcel() {
    if (typeof XLSX === "undefined") {
      Utils.toast("Không tải được thư viện Excel (kiểm tra kết nối mạng)", "error");
      return;
    }
    const stats = getDailyStats(state.reportDate);
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      { "Chỉ tiêu": "Ngày báo cáo", "Giá trị": Utils.formatDateVN(stats.dateKey) },
      { "Chỉ tiêu": "Tổng hóa đơn hoàn thành", "Giá trị": stats.completed.length },
      { "Chỉ tiêu": "Hóa đơn đã hủy", "Giá trị": stats.cancelled.length },
      { "Chỉ tiêu": "Tổng số món bán ra", "Giá trị": stats.totalItems },
      { "Chỉ tiêu": "Doanh thu tiền mặt", "Giá trị": stats.byPayment["Tiền mặt"] || 0 },
      { "Chỉ tiêu": "Doanh thu chuyển khoản", "Giá trị": stats.byPayment["Chuyển khoản"] || 0 },
      { "Chỉ tiêu": "Doanh thu Thẻ/Ví", "Giá trị": stats.byPayment["Thẻ/Ví"] || 0 },
      { "Chỉ tiêu": "Tổng giảm giá", "Giá trị": stats.totalDiscount },
      { "Chỉ tiêu": "Tổng doanh thu", "Giá trị": stats.revenue },
      { "Chỉ tiêu": "Lợi nhuận ước tính", "Giá trị": stats.profit }
    ];
    const ws1 = XLSX.utils.json_to_sheet(summaryRows);
    ws1["!cols"] = [{ wch: 28 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, ws1, "TongHopNgay");

    const itemRows = stats.itemList.map((it, idx) => ({
      "STT": idx + 1,
      "Tên món": it.name,
      "Số lượng bán": it.qty,
      "Doanh thu": it.revenue
    }));
    const ws2 = XLSX.utils.json_to_sheet(itemRows.length ? itemRows : [{ "Thông báo": "Chưa có món bán trong ngày" }]);
    ws2["!cols"] = [{ wch: 6 }, { wch: 28 }, { wch: 14 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws2, "MonBanTrongNgay");

    XLSX.writeFile(wb, `BaoCaoCuoiNgay_${stats.dateKey}.xlsx`);
    Utils.toast("Đã xuất file Excel báo cáo cuối ngày!", "success");
  }

  // =========================================================================
  // RENDER VIEW 1: QUẦY BÁN HÀNG (CÓ SWIPE NGANG ĐỔI NHÓM)
  // =========================================================================
  function renderSellView() {
    const menu = Store.getMenu();
    const filtered = getFilteredMenu();
    const categories = getCategoriesList();
    const catIdx = Math.max(0, categories.indexOf(state.category));
    const { subtotal, discount, shipping, total, change } = calcCartTotals();
    const activeTable = getActiveTableObj();
    const activeOrder = activeTable ? Store.getTableOrder(activeTable.id) : null;
    const animClass = state.swipeAnim === "left" ? "swipe-left-in" : state.swipeAnim === "right" ? "swipe-right-in" : "";

    const menuHtml = menu.length === 0
      ? `
        <div class="empty-state">
          <div class="empty-icon">🍽️</div>
          <div class="empty-title">Thực đơn đang trống</div>
          <div class="empty-desc">Hệ thống không tạo sẵn hàng mẫu. Bạn hãy sang trang Thực đơn để tự thêm các món ăn và nước uống của quán nhé.</div>
          <button class="btn btn-primary" onclick="App.navigate('menu')">+ Thêm món vào thực đơn</button>
        </div>
      `
      : filtered.length === 0
        ? `<div class="empty-state"><div class="empty-title">Không tìm thấy món phù hợp</div><div class="empty-desc">Lướt ngang để chuyển sang nhóm khác hoặc chọn danh mục "Tất cả".</div></div>`
        : `<div class="pos-menu-grid ${animClass}">
            ${(() => {
              const inventory = Store.getInventory();
              return filtered.map((item) => {
                const rec = Utils.evaluateRecipe(item.recipe, inventory);
                let stockLine = "";
                if (rec.hasRecipe && rec.maxServings !== null) {
                  const cls = rec.maxServings <= 0 ? "empty" : rec.maxServings <= 5 ? "low" : "";
                  stockLine = `<div class="pos-stock-pill ${cls}">${rec.maxServings <= 0 ? "⚠️ Kho thiếu NL" : `Kho đủ ~${rec.maxServings} phần`}</div>`;
                }
                return `
                  <div class="pos-item-card ${item.available === false ? "sold-out" : ""}" onclick="AppPages.pos.addToCart('${item.id}')">
                    <div class="pos-item-thumb">
                      ${item.image ? `<img src="${Utils.escapeHtml(item.image)}" alt="${Utils.escapeHtml(item.name)}" />` : "🍜"}
                      ${item.available === false ? `<span class="badge badge-danger pos-item-badge">Hết món</span>` : ""}
                    </div>
                    <div class="pos-item-body">
                      <div class="pos-item-cat">${Utils.escapeHtml(item.category || "Chưa phân loại")}</div>
                      <div class="pos-item-name">${Utils.escapeHtml(item.name)}</div>
                      ${stockLine}
                      <div class="pos-item-price">${Utils.formatMoney(item.price)}</div>
                    </div>
                  </div>
                `;
              }).join("");
            })()}
          </div>`;

    const cartHtml = state.cart.length === 0
      ? `<div class="text-center text-muted" style="padding:36px 12px;">
           <div style="font-size:28px;margin-bottom:6px;">🛒</div>
           Chưa có món nào trong đơn.<br/>Bấm vào món bên trái để thêm.
         </div>`
      : state.cart.map((c, idx) => `
          <div class="cart-row ${c.served ? "cart-row-served" : ""}">
            <div class="cart-row-top">
              <label style="display:flex;align-items:flex-start;gap:7px;cursor:pointer;flex:1;">
                <input type="checkbox" ${c.served ? "checked" : ""} onchange="AppPages.pos.toggleCartItemServed(${idx})" title="Check đã lên món" style="margin-top:3px;" />
                <span class="cart-row-name">${Utils.escapeHtml(c.name)}</span>
              </label>
              <div class="font-bold">${Utils.formatMoney(c.price * c.qty)}</div>
            </div>
            <div class="cart-row-controls">
              <div class="text-muted" style="font-size:12px;">
                ${Utils.formatMoney(c.price)} / món ${c.served ? '<span class="badge badge-success" style="margin-left:4px;">✓ Đã lên</span>' : ""}
              </div>
              <div class="qty-stepper">
                <button onclick="AppPages.pos.updateQty(${idx}, -1)">−</button>
                <span>${c.qty}</span>
                <button onclick="AppPages.pos.updateQty(${idx}, 1)">+</button>
              </div>
            </div>
            <input class="cart-note-input" placeholder="Ghi chú món (ít đá, không hành...)" value="${Utils.escapeHtml(c.note)}" oninput="AppPages.pos.setItemNote(${idx}, this.value)" />
          </div>
        `).join("");

    const tableBannerHtml = activeTable
      ? `
        <div class="active-table-banner">
          <div>
            <div class="font-bold" style="color:var(--primary);">🪑 Đang phục vụ: ${Utils.escapeHtml(activeTable.name)}</div>
            <div style="font-size:11.5px;color:var(--text-muted);">
              ${Utils.escapeHtml(activeTable.area || "")}
              ${activeOrder && activeOrder.openedAt ? ` • Vào lúc <strong>${Utils.formatTimeOnly(activeOrder.openedAt)}</strong> (<span data-opened-at="${activeOrder.openedAt}">${Utils.formatElapsedTime(activeOrder.openedAt)}</span>)` : " • Bàn mới (chưa gọi món)"}
            </div>
          </div>
          <div class="toolbar-group" style="gap:5px;">
            ${activeOrder ? `<button class="btn btn-outline btn-sm" onclick="AppPages.pos.openMoveMergeModal('${activeTable.id}')">⇄ Chuyển</button>` : ""}
            <button class="btn btn-outline btn-sm" onclick="AppPages.pos.setSubView('tables')">Sơ đồ</button>
            <button class="btn btn-outline btn-sm" onclick="AppPages.pos.switchToWalkIn()" title="Tạo đơn lẻ không gắn bàn">Đơn lẻ</button>
          </div>
        </div>
      `
      : `
        <div class="walkin-table-banner">
          <span class="text-muted" style="font-size:12.5px;">🛍️ Đơn lẻ (không gắn bàn)</span>
          <button class="btn btn-soft btn-sm" onclick="AppPages.pos.setSubView('tables')">🪑 Chọn bàn</button>
        </div>
      `;

    return `
      <div class="pos-layout">
        <div id="pos-swipe-zone" class="pos-swipe-zone">
          <div class="card" style="margin-bottom:12px;">
            <div class="toolbar" style="margin-bottom:8px;">
              <div class="toolbar-group">
                <input id="pos-search-input" class="input" style="width:240px;" placeholder="🔍 Tìm tên món hoặc mã món..." value="${Utils.escapeHtml(state.search)}" oninput="AppPages.pos.setSearch(this.value)" />
                <select class="select filter-select" onchange="AppPages.pos.setCategory(this.value)" title="Lọc theo danh mục món">
                  ${categories.map((cat) => `
                    <option value="${Utils.escapeHtml(cat)}" ${state.category === cat ? "selected" : ""}>Danh mục: ${Utils.escapeHtml(cat)}</option>
                  `).join("")}
                </select>
              </div>
              <button class="btn btn-outline btn-sm" onclick="App.navigate('menu')">⚙️ Quản lí thực đơn</button>
            </div>

            ${categories.length > 1 ? `
              <div class="swipe-cat-bar">
                <button type="button" class="swipe-arrow-btn" onclick="AppPages.pos.stepCategory(-1)" title="Nhóm trước">‹</button>
                <div class="swipe-cat-center">
                  <div class="swipe-cat-current">${Utils.escapeHtml(state.category)} <span class="text-muted" style="font-weight:500;">(${catIdx + 1}/${categories.length})</span></div>
                  <div class="swipe-dots">
                    ${categories.map((c, i) => `<span class="swipe-dot ${i === catIdx ? "active" : ""}"></span>`).join("")}
                  </div>
                </div>
                <button type="button" class="swipe-arrow-btn" onclick="AppPages.pos.stepCategory(1)" title="Nhóm tiếp">›</button>
              </div>
            ` : ""}
          </div>
          ${menuHtml}
        </div>

        <aside class="pos-cart">
          ${tableBannerHtml}
          <div class="pos-cart-header">
            <div class="font-bold">Đơn hiện tại (${state.cart.reduce((s, i) => s + i.qty, 0)} món)</div>
            ${state.cart.length ? `<button class="btn btn-outline btn-sm" onclick="AppPages.pos.clearCart()">${activeTable ? "Trả bàn trống" : "Xóa giỏ"}</button>` : ""}
          </div>

          <div class="pos-cart-items">${cartHtml}</div>

          <div class="pos-cart-footer">
            <div class="form-grid" style="margin-bottom:8px;">
              ${activeTable ? `
                <div class="form-group">
                  <label class="form-label">Bàn phục vụ</label>
                  <input class="input" value="${Utils.escapeHtml(activeTable.name)}" disabled style="background:var(--bg-subtle);font-weight:700;" />
                </div>
              ` : `
                <div class="form-group">
                  <label class="form-label">Hình thức</label>
                  <select class="select" onchange="AppPages.pos.setOrderType(this.value)">
                    ${["Tại quán", "Mang về", "Giao hàng"].map((t) => `<option value="${t}" ${state.orderType === t ? "selected" : ""}>${t}</option>`).join("")}
                  </select>
                </div>
              `}
              <div class="form-group">
                <label class="form-label">Thanh toán</label>
                <select class="select" onchange="AppPages.pos.setPaymentMethod(this.value)">
                  ${["Tiền mặt", "Chuyển khoản", "Thẻ/Ví"].map((p) => `<option value="${p}" ${state.paymentMethod === p ? "selected" : ""}>${p}</option>`).join("")}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Giảm giá (đ)</label>
                <input id="pos-discount-input" type="number" min="0" step="1000" class="input" value="${state.discount}" oninput="AppPages.pos.setField('discount', this.value)" />
              </div>
              ${!activeTable && state.orderType === "Giao hàng" ? `
                <div class="form-group">
                  <label class="form-label">Phí giao (đ)</label>
                  <input id="pos-shipping-input" type="number" min="0" step="1000" class="input" value="${state.shippingFee}" oninput="AppPages.pos.setField('shippingFee', this.value)" />
                </div>
              ` : `
                <div class="form-group">
                  <label class="form-label">Ghi chú đơn</label>
                  <input class="input" placeholder="VD: Khách quen, lấy thêm chén..." value="${Utils.escapeHtml(state.customerNote)}" oninput="AppPages.pos.setField('customerNote', this.value)" />
                </div>
              `}
            </div>

            ${!activeTable && state.orderType === "Giao hàng" ? `
              <div class="form-group" style="margin-bottom:8px;">
                <input class="input" placeholder="Tên khách, SĐT, địa chỉ giao hàng..." value="${Utils.escapeHtml(state.customerNote)}" oninput="AppPages.pos.setField('customerNote', this.value)" />
              </div>
            ` : ""}

            ${state.paymentMethod === "Tiền mặt" ? `
              <div class="form-group" style="margin-bottom:8px;">
                <label class="form-label">Tiền khách đưa (đ)</label>
                <input id="pos-cash-input" type="number" min="0" step="1000" class="input" placeholder="Nhập tiền khách đưa..." value="${state.cashReceived}" oninput="AppPages.pos.setField('cashReceived', this.value)" />
                <div class="quick-cash-row">
                  ${[total, 50000, 100000, 200000, 500000].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).map((amt) => `
                    <button type="button" class="quick-cash-btn" onclick="AppPages.pos.setQuickCash(${amt})">${Utils.formatNumber(amt)}</button>
                  `).join("")}
                </div>
              </div>
            ` : state.paymentMethod === "Chuyển khoản" ? `
              <button type="button" class="btn btn-soft btn-sm btn-block" style="margin-bottom:8px;" onclick="AppPages.pos.openQrModal()">
                📱 Hiện mã QR Chuyển khoản
              </button>
            ` : ""}

            <div class="summary-line"><span>Tạm tính</span><span>${Utils.formatMoney(subtotal)}</span></div>
            ${discount > 0 ? `<div class="summary-line"><span>Giảm giá</span><span class="text-danger">-${Utils.formatMoney(discount)}</span></div>` : ""}
            ${shipping > 0 ? `<div class="summary-line"><span>Phí giao hàng</span><span>${Utils.formatMoney(shipping)}</span></div>` : ""}
            <div class="summary-total"><span>Tổng thanh toán</span><span>${Utils.formatMoney(total)}</span></div>
            ${state.paymentMethod === "Tiền mặt" && Number(state.cashReceived) > 0 ? `
              <div class="summary-line font-bold" style="margin-bottom:10px;">
                <span>${change >= 0 ? "Tiền thối lại khách" : "Khách đưa còn thiếu"}</span>
                <span class="${change >= 0 ? "text-success" : "text-danger"}">${Utils.formatMoney(Math.abs(change))}</span>
              </div>
            ` : ""}

            ${activeTable && state.cart.length ? `
              <div style="font-size:11.5px;color:var(--success);margin-bottom:8px;text-align:center;">
                ✓ Đơn của <strong>${Utils.escapeHtml(activeTable.name)}</strong> đã tự động lưu tạm. Bạn có thể chuyển sang bàn khác hoặc thanh toán ngay.
              </div>
            ` : ""}

            <button class="btn btn-primary btn-lg btn-block" onclick="AppPages.pos.checkout()" ${!state.cart.length ? "disabled" : ""}>
              ✓ Thanh toán ${activeTable ? `(${Utils.escapeHtml(activeTable.name)})` : ""}
            </button>
          </div>
        </aside>
      </div>
    `;
  }

  // =========================================================================
  // RENDER VIEW 2: SƠ ĐỒ BÀN (THỜI GIAN NGỒI + CHECK THỰC ĐƠN MÓN TRỰC TIẾP)
  // =========================================================================
  function renderTablesView() {
    const tables = Store.getTables();
    const orders = Store.getTableOrders();
    const settings = Store.getSettings();
    const areas = ["Tất cả", ...new Set([...(settings.tableAreas || []), ...tables.map((t) => t.area).filter(Boolean)])];

    if (!tables.length) {
      return `
        <div class="empty-state">
          <div class="empty-icon">🪑</div>
          <div class="empty-title">Chưa có sơ đồ bàn nào</div>
          <div class="empty-desc">Hãy vào trang Thiết lập sơ đồ bàn để tạo các bàn cho quán. Sau khi tạo, bạn có thể theo dõi thời gian ngồi và check từng món đã lên ngay tại đây.</div>
          <button class="btn btn-primary" onclick="App.navigate('tables')">⚙️ Thiết lập sơ đồ bàn ngay</button>
        </div>
      `;
    }

    const filtered = tables.filter((t) => {
      if (state.tableAreaFilter !== "Tất cả" && t.area !== state.tableAreaFilter) return false;
      const ord = orders[t.id];
      const busy = ord && Array.isArray(ord.items) && ord.items.length > 0;
      if (state.tableStatusFilter === "Đang có khách" && !busy) return false;
      if (state.tableStatusFilter === "Bàn trống" && busy) return false;
      return true;
    });

    const busyTotal = tables.filter((t) => orders[t.id] && orders[t.id].items && orders[t.id].items.length).length;

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <select class="select filter-select" onchange="AppPages.pos.setTableFilter('tableAreaFilter', this.value)">
              ${areas.map((a) => `<option value="${Utils.escapeHtml(a)}" ${state.tableAreaFilter === a ? "selected" : ""}>Khu vực: ${Utils.escapeHtml(a)}</option>`).join("")}
            </select>
            <select class="select filter-select" onchange="AppPages.pos.setTableFilter('tableStatusFilter', this.value)">
              ${["Tất cả", "Đang có khách", "Bàn trống"].map((st) => `<option value="${st}" ${state.tableStatusFilter === st ? "selected" : ""}>Trạng thái: ${st}</option>`).join("")}
            </select>
          </div>
          <div class="toolbar-group">
            <span class="badge badge-warning">Đang có khách: ${busyTotal}/${tables.length} bàn</span>
            <button class="btn btn-outline btn-sm" onclick="App.navigate('tables')">⚙️ Thiết lập sơ đồ bàn</button>
          </div>
        </div>
      </div>

      ${filtered.length === 0
        ? `<div class="empty-state"><div class="empty-title">Không có bàn nào khớp bộ lọc</div></div>`
        : `<div class="pos-table-grid">
            ${filtered.map((t) => {
              const ord = orders[t.id];
              const isBusy = ord && Array.isArray(ord.items) && ord.items.length > 0;

              if (!isBusy) {
                return `
                  <div class="pos-table-card empty" onclick="AppPages.pos.openTableForOrder('${t.id}')">
                    <div class="pos-table-head">
                      <div>
                        <div class="pos-table-name">${Utils.escapeHtml(t.name)}</div>
                        <div class="text-muted" style="font-size:12px;">${Utils.escapeHtml(t.area || "Trong nhà")} • ${t.seats || 4} chỗ</div>
                      </div>
                      <span class="badge badge-success">Trống</span>
                    </div>
                    <div class="pos-table-empty-body">
                      Bấm để mở bàn & gọi món
                    </div>
                  </div>
                `;
              }

              const totalMoney = Math.max(0, ord.items.reduce((s, it) => s + it.price * it.qty, 0) - (Number(ord.discount) || 0));
              const totalDishCount = ord.items.length;
              const servedCount = ord.items.filter((it) => it.served).length;
              const allServed = servedCount === totalDishCount;

              return `
                <div class="pos-table-card busy ${state.activeTableId === t.id ? "selected" : ""}">
                  <div class="pos-table-head">
                    <div>
                      <div class="pos-table-name">${Utils.escapeHtml(t.name)}</div>
                      <div class="pos-table-time">
                        🕒 Vào ${Utils.formatTimeOnly(ord.openedAt)} • <strong data-opened-at="${ord.openedAt}">${Utils.formatElapsedTime(ord.openedAt)}</strong>
                      </div>
                    </div>
                    <span class="badge ${allServed ? "badge-success" : "badge-warning"}">
                      ${allServed ? "✓ Đủ món" : `Lên ${servedCount}/${totalDishCount}`}
                    </span>
                  </div>

                  <div class="pos-table-checklist">
                    ${ord.items.map((it, idx) => `
                      <label class="table-check-item ${it.served ? "done" : ""}">
                        <input type="checkbox" ${it.served ? "checked" : ""} onchange="AppPages.pos.toggleTableItemServed('${t.id}', ${idx})" />
                        <span class="table-check-name">
                          ${Utils.escapeHtml(it.name)}
                          ${it.note ? `<small class="text-muted"> (${Utils.escapeHtml(it.note)})</small>` : ""}
                        </span>
                        <span class="table-check-qty">x${it.qty}</span>
                      </label>
                    `).join("")}
                  </div>

                  <div class="pos-table-foot">
                    <div class="pos-table-total">${Utils.formatMoney(totalMoney)}</div>
                    <div class="toolbar-group" style="gap:6px;">
                      <button class="btn btn-outline btn-sm" onclick="AppPages.pos.openMoveMergeModal('${t.id}')" title="Chuyển hoặc gộp bàn">⇄</button>
                      <button class="btn btn-primary btn-sm" onclick="AppPages.pos.openTableForOrder('${t.id}')">Gọi thêm / Thu tiền</button>
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>`
      }
    `;
  }

  // =========================================================================
  // RENDER VIEW 3: BÁO CÁO CUỐI NGÀY
  // =========================================================================
  function renderEodView() {
    const s = Store.getSettings();
    const stats = getDailyStats(state.reportDate);
    const shiftFloat = state.shiftFloat !== null ? Number(state.shiftFloat) : Number(s.defaultShiftFloat) || 0;
    const expectedCash = shiftFloat + (stats.byPayment["Tiền mặt"] || 0);
    const actualCash = state.actualCashCounted !== "" ? Number(state.actualCashCounted) : null;
    const diff = actualCash !== null ? actualCash - expectedCash : null;

    return `
      <div class="card" style="margin-bottom:16px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <label class="form-label">Chọn ngày chốt báo cáo:</label>
            <input type="date" class="input" style="width:auto;" value="${state.reportDate}" onchange="AppPages.pos.setReportDate(this.value)" />
            <button class="btn btn-outline btn-sm" onclick="AppPages.pos.setReportDate(Utils.todayKey())">Hôm nay</button>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-primary" onclick="AppPages.pos.exportDailyReportExcel()">📥 Xuất Excel ngày</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label"><span>Doanh thu ngày</span><span>💰</span></div>
          <div class="kpi-value text-success">${Utils.formatMoney(stats.revenue)}</div>
          <div class="kpi-sub">Giảm giá: ${Utils.formatMoney(stats.totalDiscount)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Tổng hóa đơn</span><span>🧾</span></div>
          <div class="kpi-value">${stats.completed.length}</div>
          <div class="kpi-sub">TB: ${Utils.formatMoney(stats.avgOrder)}/đơn • Hủy: ${stats.cancelled.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Tổng món bán ra</span><span>🍜</span></div>
          <div class="kpi-value">${stats.totalItems}</div>
          <div class="kpi-sub">Tại quán: ${stats.byOrderType["Tại quán"] || 0} • Mang về: ${stats.byOrderType["Mang về"] || 0}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Lợi nhuận ước tính</span><span>📈</span></div>
          <div class="kpi-value">${Utils.formatMoney(stats.profit)}</div>
          <div class="kpi-sub">Giá vốn ghi nhận: ${Utils.formatMoney(stats.totalCost)}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div class="card-title">💵 Đối soát két tiền mặt & Phương thức TT</div>
          </div>
          <table class="data-table" style="margin-bottom:14px;">
            <tbody>
              <tr><td>Tiền mặt bán trong ngày</td><td class="text-right font-bold">${Utils.formatMoney(stats.byPayment["Tiền mặt"] || 0)}</td></tr>
              <tr><td>Chuyển khoản ngân hàng</td><td class="text-right font-bold">${Utils.formatMoney(stats.byPayment["Chuyển khoản"] || 0)}</td></tr>
              <tr><td>Thẻ / Ví điện tử</td><td class="text-right font-bold">${Utils.formatMoney(stats.byPayment["Thẻ/Ví"] || 0)}</td></tr>
            </tbody>
          </table>

          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Tiền quỹ đầu ca (đ)</label>
              <input id="eod-float-input" type="number" min="0" step="1000" class="input" value="${shiftFloat}" oninput="AppPages.pos.setShiftFloat(this.value)" />
            </div>
            <div class="form-group">
              <label class="form-label">Tiền mặt thực kiểm cuối ngày (đ)</label>
              <input id="eod-actual-input" type="number" min="0" step="1000" class="input" placeholder="Nhập tiền đếm được..." value="${state.actualCashCounted}" oninput="AppPages.pos.setActualCash(this.value)" />
            </div>
          </div>

          <div style="margin-top:12px;padding:12px;border-radius:10px;background:var(--bg-subtle);">
            <div class="summary-line"><span>Tiền két lý thuyết (Đầu ca + Tiền mặt bán):</span><strong>${Utils.formatMoney(expectedCash)}</strong></div>
            ${actualCash !== null ? `
              <div class="summary-line" style="margin-bottom:0;">
                <span>Chênh lệch thực kiểm:</span>
                <strong class="${diff === 0 ? "text-success" : diff > 0 ? "badge-info" : "text-danger"}">
                  ${diff === 0 ? "Khớp 100% (0đ)" : (diff > 0 ? `Dư +${Utils.formatMoney(diff)}` : `Thiếu ${Utils.formatMoney(diff)}`)}
                </strong>
              </div>
            ` : `<div class="text-muted" style="font-size:12px;">Nhập số tiền đếm thực tế trong két để tự động tính chênh lệch thừa/thiếu.</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title">🔥 Thống kê món bán ra trong ngày</div>
            <span class="badge badge-neutral">${stats.itemList.length} loại món</span>
          </div>
          ${stats.itemList.length === 0
            ? `<div class="text-center text-muted" style="padding:36px 10px;">Chưa có đơn hàng nào trong ngày ${Utils.formatDateVN(stats.dateKey)}.</div>`
            : `<div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Tên món</th><th class="text-center">SL</th><th class="text-right">Doanh thu</th></tr></thead>
                  <tbody>
                    ${stats.itemList.map((it) => `
                      <tr>
                        <td class="font-bold">${Utils.escapeHtml(it.name)}</td>
                        <td class="text-center"><span class="badge badge-info">${it.qty}</span></td>
                        <td class="text-right font-bold">${Utils.formatMoney(it.revenue)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>`
          }
        </div>
      </div>
    `;
  }

  function render() {
    const container = document.getElementById("main-content");
    const todayCount = Store.getInvoices().filter((i) => i.dateKey === Utils.todayKey() && i.status !== "Đã hủy").length;
    const allTables = Store.getTables();
    const tableOrders = Store.getTableOrders();
    const busyTables = allTables.filter((t) => tableOrders[t.id] && tableOrders[t.id].items && tableOrders[t.id].items.length).length;

    container.innerHTML = `
      <div class="toolbar" style="margin-bottom:10px;">
        <div class="pos-subtabs" style="margin-bottom:0;">
          <button class="pos-subtab ${state.subView === "sell" ? "active" : ""}" onclick="AppPages.pos.setSubView('sell')">
            🛒 Quầy bán hàng
          </button>
          <button class="pos-subtab ${state.subView === "tables" ? "active" : ""}" onclick="AppPages.pos.setSubView('tables')">
            🪑 Sơ đồ bàn <span class="badge ${busyTables > 0 ? "badge-warning" : "badge-neutral"}" style="margin-left:4px;">${busyTables}/${allTables.length}</span>
          </button>
          <button class="pos-subtab ${state.subView === "eod" ? "active" : ""}" onclick="AppPages.pos.setSubView('eod')">
            📊 Báo cáo cuối ngày <span class="badge badge-info" style="margin-left:4px;">${todayCount} đơn</span>
          </button>
        </div>
      </div>
      ${state.subView === "sell" ? renderSellView() : state.subView === "tables" ? renderTablesView() : renderEodView()}
    `;

    if (state.subView === "sell") {
      bindMenuSwipeEvents();
    }
  }

  return {
    title: "Bán hàng, Sơ đồ bàn & Báo cáo ngày",
    subtitle: "Lên đơn nhanh (lướt ngang đổi nhóm), theo dõi bàn ngồi & chốt sổ cuối ngày",
    render,
    addToCart,
    updateQty,
    clearCart,
    checkout,
    openQrModal,
    exportDailyReportExcel,
    stepCategory,
    openTableForOrder,
    switchToWalkIn,
    toggleTableItemServed,
    toggleCartItemServed,
    openMoveMergeModal,
    confirmMoveMerge,
    reloadActiveTableFromStore,
    refreshTableTimers,
    setSubView(v) {
      state.subView = v;
      render();
    },
    setSearch(val) {
      state.search = val;
      Utils.preserveFocus(render);
    },
    setCategory(cat) {
      state.category = cat;
      render();
    },
    setTableFilter(k, v) {
      state[k] = v;
      render();
    },
    setOrderType(val) {
      state.orderType = val;
      if (val === "Giao hàng") {
        state.shippingFee = Number(Store.getSettings().defaultShippingFee) || 0;
      } else {
        state.shippingFee = 0;
      }
      render();
    },
    setPaymentMethod(val) {
      state.paymentMethod = val;
      syncActiveTableOrder();
      render();
    },
    setField(field, val) {
      state[field] = val;
      syncActiveTableOrder();
      if (field === "discount" || field === "shippingFee" || field === "cashReceived") {
        Utils.preserveFocus(render);
      }
    },
    setQuickCash(amount) {
      state.cashReceived = amount;
      render();
    },
    setItemNote(idx, val) {
      if (state.cart[idx]) {
        state.cart[idx].note = val;
        syncActiveTableOrder();
      }
    },
    setReportDate(val) {
      state.reportDate = val || Utils.todayKey();
      render();
    },
    setShiftFloat(val) {
      state.shiftFloat = val === "" ? 0 : Number(val);
      Utils.preserveFocus(render);
    },
    setActualCash(val) {
      state.actualCashCounted = val;
      Utils.preserveFocus(render);
    }
  };
})();
