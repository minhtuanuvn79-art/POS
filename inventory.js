/* ==========================================================================
   INVENTORY.JS - TRANG HÀNG HÓA & QUẢN LÍ KHO HÀNG (HỖ TRỢ ĐỊNH LƯỢNG GRAM/ML)
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.inventory = (function () {
  const state = {
    tab: "stock", // stock | logs
    search: "",
    statusFilter: "Tất cả",
    groupFilter: "Tất cả"
  };

  function renderGroupDropdownInner(query) {
    const s = Store.getSettings();
    const allGroups = [...new Set([...s.inventoryGroups, ...Store.getInventory().map((i) => i.group).filter(Boolean)])];
    const matches = allGroups.filter((g) => Utils.matchesQuery(g, query));
    const trimmed = (query || "").trim();
    const exactExists = allGroups.some((g) => g.toLowerCase() === trimmed.toLowerCase());

    let html = matches.map((g) => `
      <div class="search-option" onmousedown="event.preventDefault(); AppPages.inventory.selectGroupOption('${Utils.escapeHtml(g)}')">
        <div class="search-option-title">${Utils.escapeHtml(g)}</div>
      </div>
    `).join("");

    if (trimmed && !exactExists) {
      html += `
        <div class="search-option" onmousedown="event.preventDefault(); AppPages.inventory.selectGroupOption('${Utils.escapeHtml(trimmed)}')">
          <div class="search-option-title text-success">+ Tạo & chọn nhóm mới: "${Utils.escapeHtml(trimmed)}"</div>
        </div>
      `;
    }
    return html || `<div class="search-option-empty">Gõ tên nhóm hàng để tìm hoặc tạo mới</div>`;
  }

  function openGroupDropdown() {
    const inp = document.getElementById("inv-group");
    const dd = document.getElementById("inv-group-dropdown");
    if (!dd) return;
    dd.innerHTML = renderGroupDropdownInner(inp ? inp.value : "");
    dd.classList.remove("hidden");
  }

  function closeGroupDropdown() {
    const dd = document.getElementById("inv-group-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  function filterGroupDropdown(val) {
    const dd = document.getElementById("inv-group-dropdown");
    if (!dd) return;
    dd.innerHTML = renderGroupDropdownInner(val);
    dd.classList.remove("hidden");
  }

  function selectGroupOption(val) {
    const inp = document.getElementById("inv-group");
    if (inp) inp.value = val;
    closeGroupDropdown();
  }

  function openItemModal(editId = null) {
    const list = Store.getInventory();
    const item = editId ? list.find((i) => i.id === editId) : null;

    App.openModal({
      title: item ? "Cập nhật hàng hóa / nguyên liệu" : "Thêm hàng hóa / nguyên liệu vào kho",
      body: `
        <form class="form-grid" onsubmit="return false;">
          <div class="form-group">
            <label class="form-label">Tên hàng hóa / Nguyên liệu *</label>
            <input id="inv-name" class="input" placeholder="VD: Gạo / Cơm, Dầu ăn, Trứng gà, Ly nhựa..." value="${Utils.escapeHtml(item ? item.name : "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">Mã hàng / Barcode</label>
            <input id="inv-code" class="input" placeholder="Tự tạo nếu bỏ trống" value="${Utils.escapeHtml(item ? item.code : "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">Nhóm hàng (Gõ tìm nhanh hoặc tạo mới) <a href="javascript:void(0)" style="font-weight:500;color:var(--primary);margin-left:4px;" onclick="App.closeModal(); App.navigate('categories')">(Quản lí)</a></label>
            <div class="search-picker">
              <input id="inv-group" class="input" autocomplete="off" placeholder="🔍 Gõ tên nhóm hàng..." value="${Utils.escapeHtml(item ? (item.group || "") : (Store.getSettings().inventoryGroups[0] || ""))}"
                onfocus="AppPages.inventory.openGroupDropdown()"
                onblur="AppPages.inventory.closeGroupDropdown()"
                oninput="AppPages.inventory.filterGroupDropdown(this.value)" />
              <div id="inv-group-dropdown" class="search-dropdown hidden"></div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Đơn vị lưu kho *</label>
            <input id="inv-unit" list="unit-suggestions" class="input" placeholder="VD: kg, g, lít, ml, quả, cái..." value="${Utils.escapeHtml(item ? item.unit : "")}" />
            <datalist id="unit-suggestions">
              <option value="kg"></option>
              <option value="g"></option>
              <option value="lít"></option>
              <option value="ml"></option>
              <option value="quả"></option>
              <option value="cái"></option>
              <option value="chai"></option>
              <option value="lon"></option>
              <option value="hộp"></option>
              <option value="gói"></option>
              <option value="thùng"></option>
            </datalist>
            <div class="form-hint">Dùng <strong>kg / g</strong> hoặc <strong>lít / ml</strong> để tự động quy đổi khi trừ theo công thức món.</div>
          </div>
          <div class="form-group">
            <label class="form-label">Số lượng tồn hiện tại</label>
            <input id="inv-qty" type="number" step="any" class="input" value="${item ? item.qty : 0}" />
          </div>
          <div class="form-group">
            <label class="form-label">Mức cảnh báo tối thiểu</label>
            <input id="inv-min" type="number" step="any" class="input" value="${item ? (item.minQty || 0) : 1}" />
          </div>
          <div class="form-group">
            <label class="form-label">Giá nhập trên 1 đơn vị lưu kho (VNĐ)</label>
            <input id="inv-price" type="number" min="0" step="500" class="input" placeholder="VD: 22000 / kg gạo" value="${item ? (item.importPrice || 0) : 0}" />
            <div class="form-hint">Dùng để tự tính giá vốn món ăn theo gram / ml.</div>
          </div>
          <div class="form-group">
            <label class="form-label">Hạn sử dụng (tùy chọn)</label>
            <input id="inv-exp" type="date" class="input" value="${Utils.escapeHtml(item ? (item.expiryDate || "") : "")}" />
          </div>
          <div class="form-group full">
            <label class="form-label">Nhà cung cấp / Ghi chú</label>
            <input id="inv-note" class="input" placeholder="Tên mối hàng, số điện thoại nhập hàng..." value="${Utils.escapeHtml(item ? (item.note || "") : "")}" />
          </div>
        </form>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AppPages.inventory.saveItem(${editId ? `'${editId}'` : "null"})">Lưu hàng hóa</button>
      `
    });
  }

  function saveItem(editId) {
    const name = document.getElementById("inv-name").value.trim();
    const unit = document.getElementById("inv-unit").value.trim();
    if (!name || !unit) {
      Utils.toast("Vui lòng nhập tên hàng hóa và đơn vị lưu kho", "warning");
      return;
    }

    const list = Store.getInventory();
    const payload = {
      code: document.getElementById("inv-code").value.trim(),
      name,
      group: document.getElementById("inv-group").value.trim() || "Khác",
      unit,
      qty: Number(document.getElementById("inv-qty").value) || 0,
      minQty: Number(document.getElementById("inv-min").value) || 0,
      importPrice: Number(document.getElementById("inv-price").value) || 0,
      expiryDate: document.getElementById("inv-exp").value,
      note: document.getElementById("inv-note").value.trim(),
      updatedAt: new Date().toISOString()
    };

    if (editId) {
      const idx = list.findIndex((i) => i.id === editId);
      if (idx !== -1) {
        list[idx] = { ...list[idx], ...payload, code: payload.code || list[idx].code };
      }
      Utils.toast("Đã cập nhật hàng hóa", "success");
    } else {
      const newItem = {
        id: Utils.generateId("KH"),
        ...payload,
        code: payload.code || `HH${String(list.length + 1).padStart(3, "0")}`
      };
      list.push(newItem);
      if (newItem.qty > 0) {
        Store.addStockLog({
          itemCode: newItem.code,
          itemName: newItem.name,
          type: "Nhập kho",
          delta: newItem.qty,
          afterQty: newItem.qty,
          unit: newItem.unit,
          note: "Khởi tạo tồn kho ban đầu"
        });
      }
      Utils.toast("Đã thêm hàng hóa vào kho", "success");
    }

    const s = Store.getSettings();
    if (!s.inventoryGroups.some((g) => g.toLowerCase() === payload.group.toLowerCase())) {
      s.inventoryGroups.push(payload.group);
      Store.saveSettings(s);
    }
    Store.saveInventory(list);
    App.closeModal();
    render();
  }

  function deleteItem(id) {
    if (!confirm("Xóa mặt hàng này khỏi kho?")) return;
    Store.saveInventory(Store.getInventory().filter((i) => i.id !== id));
    Utils.toast("Đã xóa hàng hóa", "success");
    render();
  }

  function renderStockTab() {
    const list = Store.getInventory();
    const q = state.search.trim().toLowerCase();

    const s = Store.getSettings();
    const groups = ["Tất cả", ...new Set([...s.inventoryGroups, ...list.map((i) => i.group).filter(Boolean)])];

    const filtered = list.filter((it) => {
      if (state.groupFilter !== "Tất cả" && it.group !== state.groupFilter) return false;
      if (!Utils.matchesQuery(`${it.name || ""} ${it.code || ""} ${it.group || ""}`, state.search)) return false;
      const qty = Number(it.qty) || 0;
      const min = Number(it.minQty) || 0;
      if (state.statusFilter === "Hết hàng") return qty <= 0;
      if (state.statusFilter === "Sắp hết") return qty > 0 && qty <= min;
      if (state.statusFilter === "Ổn định") return qty > min;
      return true;
    });

    const totalValue = list.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.importPrice) || 0), 0);

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <input id="inv-search-input" class="input" style="width:220px;" placeholder="🔍 Tìm tên hàng, mã hàng..." value="${Utils.escapeHtml(state.search)}" oninput="AppPages.inventory.setSearch(this.value)" />
            <select class="select filter-select" onchange="AppPages.inventory.setStatusFilter(this.value)" title="Lọc theo trạng thái tồn kho">
              ${["Tất cả", "Sắp hết", "Hết hàng", "Ổn định"].map((st) => `
                <option value="${st}" ${state.statusFilter === st ? "selected" : ""}>Trạng thái: ${st}</option>
              `).join("")}
            </select>
            <select class="select filter-select" onchange="AppPages.inventory.setGroupFilter(this.value)" title="Lọc theo nhóm hàng">
              ${groups.map((g) => `
                <option value="${Utils.escapeHtml(g)}" ${state.groupFilter === g ? "selected" : ""}>Nhóm: ${Utils.escapeHtml(g)}</option>
              `).join("")}
            </select>
          </div>
          <div class="toolbar-group">
            <span class="badge badge-info">Giá trị tồn: ${Utils.formatMoney(totalValue)}</span>
            <button class="btn btn-outline btn-sm" onclick="App.navigate('stockin')">🚚 Nhập kho</button>
            <button class="btn btn-outline btn-sm" onclick="App.navigate('stocktake')">📋 Kiểm kho</button>
            <button class="btn btn-primary" onclick="AppPages.inventory.openItemModal()">+ Thêm hàng hóa</button>
          </div>
        </div>
      </div>

      ${list.length === 0
        ? `<div class="empty-state">
            <div class="empty-icon">📦</div>
            <div class="empty-title">Kho hàng đang trống</div>
            <div class="empty-desc">Thêm nguyên liệu (vd: Gạo lưu theo kg, Dầu ăn lưu theo lít...) để gắn vào công thức món ăn và tự động trừ kho khi bán.</div>
            <button class="btn btn-primary" onclick="AppPages.inventory.openItemModal()">+ Thêm hàng hóa đầu tiên</button>
          </div>`
        : `<div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Tên hàng hóa</th>
                    <th>Nhóm</th>
                    <th class="text-right">Tồn kho</th>
                    <th class="text-right">Giá nhập</th>
                    <th>HSD</th>
                    <th>Trạng thái</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((it) => {
                    const qty = Number(it.qty) || 0;
                    const min = Number(it.minQty) || 0;
                    const badge = qty <= 0
                      ? `<span class="badge badge-danger">Hết hàng</span>`
                      : qty <= min
                        ? `<span class="badge badge-warning">Sắp hết</span>`
                        : `<span class="badge badge-success">Ổn định</span>`;
                    return `
                      <tr>
                        <td>${Utils.escapeHtml(it.code)}</td>
                        <td>
                          <div class="font-bold">${Utils.escapeHtml(it.name)}</div>
                          ${it.note ? `<div class="text-muted" style="font-size:12px;">${Utils.escapeHtml(it.note)}</div>` : ""}
                        </td>
                        <td><span class="badge badge-neutral">${Utils.escapeHtml(it.group || "")}</span></td>
                        <td class="text-right font-bold">${Utils.formatQty(qty)} ${Utils.escapeHtml(it.unit)}</td>
                        <td class="text-right">${Utils.formatMoney(it.importPrice || 0)}</td>
                        <td>${it.expiryDate ? Utils.formatDateVN(it.expiryDate) : "—"}</td>
                        <td>${badge}</td>
                        <td class="text-right" style="white-space:nowrap;">
                          <button class="btn btn-outline btn-sm" onclick="AppPages.inventory.openItemModal('${it.id}')">Sửa</button>
                          <button class="btn btn-outline btn-sm text-danger" onclick="AppPages.inventory.deleteItem('${it.id}')">Xóa</button>
                        </td>
                      </tr>
                    `;
                  }).join("")}
                </tbody>
              </table>
            </div>
          </div>`
      }
    `;
  }

  function renderLogsTab() {
    const logs = Store.getStockLogs();
    const badgeClass = (type) => {
      if (type === "Nhập kho" || type === "Hoàn kho") return "badge-success";
      if (type === "Xuất kho") return "badge-warning";
      if (type === "Bán hàng") return "badge-danger";
      return "badge-info";
    };

    return `
      <div class="card">
        <div class="card-header">
          <div class="card-title">Lịch sử nhập / xuất / tự động trừ kho khi bán</div>
          <span class="badge badge-neutral">${logs.length} bản ghi</span>
        </div>
        ${logs.length === 0
          ? `<div class="text-center text-muted" style="padding:36px;">Chưa có lịch sử nhập xuất kho.</div>`
          : `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Thời gian</th><th>Loại</th><th>Hàng hóa</th><th class="text-right">Thay đổi</th><th class="text-right">Tồn sau GD</th><th>Ghi chú</th></tr></thead>
                <tbody>
                  ${logs.map((l) => `
                    <tr>
                      <td>${Utils.formatDateTime(l.createdAt)}</td>
                      <td><span class="badge ${badgeClass(l.type)}">${Utils.escapeHtml(l.type)}</span></td>
                      <td class="font-bold">${Utils.escapeHtml(l.itemName)}</td>
                      <td class="text-right font-bold ${l.delta >= 0 ? "text-success" : "text-danger"}">${l.delta >= 0 ? "+" : ""}${Utils.formatQty(l.delta)} ${Utils.escapeHtml(l.unit || "")}</td>
                      <td class="text-right">${Utils.formatQty(l.afterQty)} ${Utils.escapeHtml(l.unit || "")}</td>
                      <td class="text-muted" style="font-size:12.5px;">${Utils.escapeHtml(l.note || "")}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>`
        }
      </div>
    `;
  }

  function render() {
    document.getElementById("main-content").innerHTML = `
      <div class="pos-subtabs">
        <button class="pos-subtab ${state.tab === "stock" ? "active" : ""}" onclick="AppPages.inventory.setTab('stock')">📦 Danh sách kho hàng</button>
        <button class="pos-subtab ${state.tab === "logs" ? "active" : ""}" onclick="AppPages.inventory.setTab('logs')">📝 Lịch sử nhập / xuất / trừ kho</button>
      </div>
      ${state.tab === "stock" ? renderStockTab() : renderLogsTab()}
    `;
  }

  return {
    title: "Hàng hóa & Kho hàng",
    subtitle: "Theo dõi tồn kho nguyên liệu (kg, g, lít, ml...) & lịch sử tự trừ kho khi bán",
    render,
    openGroupDropdown,
    closeGroupDropdown,
    filterGroupDropdown,
    selectGroupOption,
    openItemModal,
    saveItem,
    deleteItem,
    setTab(t) { state.tab = t; render(); },
    setSearch(v) { state.search = v; Utils.preserveFocus(render); },
    setStatusFilter(f) { state.statusFilter = f; render(); },
    setGroupFilter(g) { state.groupFilter = g; render(); }
  };
})();
