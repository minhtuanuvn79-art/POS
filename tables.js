/* ==========================================================================
   TABLES.JS - TRANG THIẾT LẬP SƠ ĐỒ BÀN & KHU VỰC PHỤC VỤ
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.tables = (function () {
  const state = {
    areaFilter: "Tất cả",
    search: ""
  };

  function getAreas() {
    const s = Store.getSettings();
    const fromTables = Store.getTables().map((t) => t.area).filter(Boolean);
    return [...new Set([...(s.tableAreas || []), ...fromTables])];
  }

  // --- Combobox tìm nhanh / tạo mới khu vực trong modal ---
  function renderAreaDropdownInner(query) {
    const allAreas = getAreas();
    const matches = allAreas.filter((a) => Utils.matchesQuery(a, query));
    const trimmed = (query || "").trim();
    const exists = allAreas.some((a) => a.toLowerCase() === trimmed.toLowerCase());

    let html = matches.map((a) => `
      <div class="search-option" onmousedown="event.preventDefault(); AppPages.tables.selectAreaOption('${Utils.escapeHtml(a)}')">
        <div class="search-option-title">${Utils.escapeHtml(a)}</div>
      </div>
    `).join("");

    if (trimmed && !exists) {
      html += `
        <div class="search-option" onmousedown="event.preventDefault(); AppPages.tables.selectAreaOption('${Utils.escapeHtml(trimmed)}')">
          <div class="search-option-title text-success">+ Tạo & chọn khu vực mới: "${Utils.escapeHtml(trimmed)}"</div>
        </div>
      `;
    }
    return html || `<div class="search-option-empty">Gõ tên khu vực để chọn hoặc tạo mới</div>`;
  }

  function openAreaDropdown(inputId = "tb-area", ddId = "tb-area-dd") {
    const inp = document.getElementById(inputId);
    const dd = document.getElementById(ddId);
    if (!dd) return;
    dd.innerHTML = renderAreaDropdownInner(inp ? inp.value : "");
    dd.classList.remove("hidden");
  }

  function closeAreaDropdown(ddId = "tb-area-dd") {
    const dd = document.getElementById(ddId);
    if (dd) dd.classList.add("hidden");
  }

  function filterAreaDropdown(val, ddId = "tb-area-dd") {
    const dd = document.getElementById(ddId);
    if (!dd) return;
    dd.innerHTML = renderAreaDropdownInner(val);
    dd.classList.remove("hidden");
  }

  function selectAreaOption(val) {
    const inp = document.getElementById("tb-area") || document.getElementById("batch-area");
    if (inp) inp.value = val;
    closeAreaDropdown("tb-area-dd");
    closeAreaDropdown("batch-area-dd");
  }

  function ensureAreaSaved(areaName) {
    const trimmed = (areaName || "").trim();
    if (!trimmed) return "Trong nhà";
    const s = Store.getSettings();
    if (!s.tableAreas.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      s.tableAreas.push(trimmed);
      Store.saveSettings(s);
    }
    return trimmed;
  }

  function openTableModal(editId = null) {
    const list = Store.getTables();
    const item = editId ? list.find((t) => t.id === editId) : null;
    const defaultArea = item ? (item.area || "") : (getAreas()[0] || "Trong nhà");

    App.openModal({
      title: item ? `Chỉnh sửa ${item.name}` : "Thêm bàn mới vào sơ đồ",
      body: `
        <form class="form-grid" onsubmit="return false;">
          <div class="form-group">
            <label class="form-label">Tên bàn *</label>
            <input id="tb-name" class="input" placeholder="VD: Bàn 1, Bàn 2, Quầy bar..." value="${Utils.escapeHtml(item ? item.name : "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">Khu vực (Gõ để tìm hoặc tạo mới)</label>
            <div class="search-picker">
              <input id="tb-area" class="input" autocomplete="off" placeholder="🔍 VD: Trong nhà, Vỉa hè..." value="${Utils.escapeHtml(defaultArea)}"
                onfocus="AppPages.tables.openAreaDropdown('tb-area','tb-area-dd')"
                onblur="AppPages.tables.closeAreaDropdown('tb-area-dd')"
                oninput="AppPages.tables.filterAreaDropdown(this.value,'tb-area-dd')" />
              <div id="tb-area-dd" class="search-dropdown hidden"></div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Số chỗ ngồi (tùy chọn)</label>
            <input id="tb-seats" type="number" min="1" step="1" class="input" value="${item ? (item.seats || 4) : 4}" />
          </div>
          <div class="form-group">
            <label class="form-label">Ghi chú vị trí</label>
            <input id="tb-note" class="input" placeholder="VD: Gần cửa sổ, bàn tròn..." value="${Utils.escapeHtml(item ? (item.note || "") : "")}" />
          </div>
        </form>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AppPages.tables.saveTable(${editId ? `'${editId}'` : "null"})">
          ${item ? "Lưu thay đổi" : "Thêm bàn"}
        </button>
      `
    });
  }

  function saveTable(editId) {
    const name = document.getElementById("tb-name").value.trim();
    const areaRaw = document.getElementById("tb-area").value.trim();
    const seats = Math.max(1, Number(document.getElementById("tb-seats").value) || 4);
    const note = document.getElementById("tb-note").value.trim();

    if (!name) {
      Utils.toast("Vui lòng nhập tên bàn", "warning");
      return;
    }

    const area = ensureAreaSaved(areaRaw || "Trong nhà");
    const list = Store.getTables();

    if (editId) {
      const idx = list.findIndex((t) => t.id === editId);
      if (idx !== -1) {
        list[idx] = { ...list[idx], name, area, seats, note };
      }
      Utils.toast("Đã cập nhật thông tin bàn", "success");
    } else {
      list.push({
        id: Utils.generateId("TB"),
        name,
        area,
        seats,
        note
      });
      Utils.toast(`Đã thêm "${name}" vào sơ đồ`, "success");
    }

    Store.saveTables(list);
    App.closeModal();
    render();
  }

  function openBatchModal() {
    const defaultArea = getAreas()[0] || "Trong nhà";
    const nextNum = Store.getTables().length + 1;

    App.openModal({
      title: "⚡ Tạo nhanh hàng loạt bàn",
      body: `
        <div class="text-muted" style="font-size:12.5px;margin-bottom:12px;">
          Tạo nhiều bàn liên tiếp chỉ trong 1 lần (ví dụ: Bàn 1 đến Bàn 10).
        </div>
        <form class="form-grid" onsubmit="return false;">
          <div class="form-group">
            <label class="form-label">Tiền tố tên bàn</label>
            <input id="batch-prefix" class="input" value="Bàn " placeholder="VD: Bàn , Bàn VIP " />
          </div>
          <div class="form-group">
            <label class="form-label">Khu vực</label>
            <div class="search-picker">
              <input id="batch-area" class="input" autocomplete="off" value="${Utils.escapeHtml(defaultArea)}"
                onfocus="AppPages.tables.openAreaDropdown('batch-area','batch-area-dd')"
                onblur="AppPages.tables.closeAreaDropdown('batch-area-dd')"
                oninput="AppPages.tables.filterAreaDropdown(this.value,'batch-area-dd')" />
              <div id="batch-area-dd" class="search-dropdown hidden"></div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Từ số</label>
            <input id="batch-from" type="number" min="1" class="input" value="${nextNum}" />
          </div>
          <div class="form-group">
            <label class="form-label">Đến số</label>
            <input id="batch-to" type="number" min="1" class="input" value="${nextNum + 7}" />
          </div>
          <div class="form-group full">
            <label class="form-label">Số chỗ ngồi mặc định mỗi bàn</label>
            <input id="batch-seats" type="number" min="1" class="input" value="4" />
          </div>
        </form>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AppPages.tables.createBatchTables()">Tạo hàng loạt</button>
      `
    });
  }

  function createBatchTables() {
    const prefix = document.getElementById("batch-prefix").value || "Bàn ";
    const fromNum = Number(document.getElementById("batch-from").value);
    const toNum = Number(document.getElementById("batch-to").value);
    const seats = Math.max(1, Number(document.getElementById("batch-seats").value) || 4);
    const area = ensureAreaSaved(document.getElementById("batch-area").value.trim() || "Trong nhà");

    if (isNaN(fromNum) || isNaN(toNum) || toNum < fromNum) {
      Utils.toast("Khoảng số bàn không hợp lệ", "warning");
      return;
    }
    if (toNum - fromNum + 1 > 60) {
      Utils.toast("Chỉ nên tạo tối đa 60 bàn mỗi lượt", "warning");
      return;
    }

    const list = Store.getTables();
    const existingNames = new Set(list.map((t) => (t.name || "").toLowerCase()));
    let created = 0;

    for (let n = fromNum; n <= toNum; n++) {
      const name = `${prefix}${n}`.trim();
      if (existingNames.has(name.toLowerCase())) continue;
      list.push({
        id: Utils.generateId("TB"),
        name,
        area,
        seats,
        note: ""
      });
      existingNames.add(name.toLowerCase());
      created++;
    }

    Store.saveTables(list);
    App.closeModal();
    Utils.toast(`Đã tạo thêm ${created} bàn ở khu vực "${area}"`, "success");
    render();
  }

  function moveTable(id, dir) {
    const list = Store.getTables();
    const idx = list.findIndex((t) => t.id === id);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[target];
    list[target] = tmp;
    Store.saveTables(list);
    render();
  }

  function deleteTable(id) {
    const list = Store.getTables();
    const target = list.find((t) => t.id === id);
    if (!target) return;
    const activeOrder = Store.getTableOrder(id);
    if (activeOrder && activeOrder.items && activeOrder.items.length) {
      if (!confirm(`"${target.name}" hiện đang có khách ngồi (${activeOrder.items.length} món chưa thanh toán). Xóa bàn sẽ xóa luôn đơn tạm này. Tiếp tục?`)) return;
      Store.clearTableOrder(id);
    } else {
      if (!confirm(`Xóa "${target.name}" khỏi sơ đồ bàn?`)) return;
    }
    Store.saveTables(list.filter((t) => t.id !== id));
    Utils.toast(`Đã xóa "${target.name}"`, "success");
    render();
  }

  function openManageAreasModal() {
    const areas = Store.getSettings().tableAreas || [];
    App.openModal({
      title: "🏷️ Quản lí khu vực bàn",
      body: `
        <div class="toolbar" style="margin-bottom:12px;">
          <input id="new-area-inp" class="input" style="flex:1;" placeholder="Nhập tên khu vực mới (VD: Sân vườn, Phòng lạnh)..."
            onkeydown="if(event.key==='Enter'){ event.preventDefault(); AppPages.tables.addArea(); }" />
          <button class="btn btn-primary btn-sm" onclick="AppPages.tables.addArea()">+ Thêm</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${areas.map((a, i) => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
              <span class="font-bold">${Utils.escapeHtml(a)}</span>
              <div class="toolbar-group">
                <button class="btn btn-outline btn-sm" onclick="AppPages.tables.renameArea(${i})">Đổi tên</button>
                <button class="btn btn-outline btn-sm text-danger" onclick="AppPages.tables.deleteArea(${i})">Xóa</button>
              </div>
            </div>
          `).join("")}
        </div>
      `,
      footer: `<button class="btn btn-primary" onclick="App.closeModal()">Xong</button>`
    });
  }

  function addArea() {
    const inp = document.getElementById("new-area-inp");
    const val = (inp ? inp.value : "").trim();
    if (!val) return;
    const s = Store.getSettings();
    if (s.tableAreas.some((a) => a.toLowerCase() === val.toLowerCase())) {
      Utils.toast("Khu vực này đã tồn tại", "warning");
      return;
    }
    s.tableAreas.push(val);
    Store.saveSettings(s);
    openManageAreasModal();
    render();
  }

  function renameArea(idx) {
    const s = Store.getSettings();
    const oldName = s.tableAreas[idx];
    if (!oldName) return;
    const next = prompt(`Đổi tên khu vực "${oldName}" thành:`, oldName);
    if (!next || !next.trim()) return;
    const trimmed = next.trim();
    s.tableAreas[idx] = trimmed;
    Store.saveSettings(s);

    const list = Store.getTables();
    list.forEach((t) => { if (t.area === oldName) t.area = trimmed; });
    Store.saveTables(list);
    openManageAreasModal();
    render();
  }

  function deleteArea(idx) {
    const s = Store.getSettings();
    if (s.tableAreas.length <= 1) {
      Utils.toast("Cần giữ ít nhất 1 khu vực", "warning");
      return;
    }
    const oldName = s.tableAreas[idx];
    if (!confirm(`Xóa khu vực "${oldName}"?`)) return;
    s.tableAreas.splice(idx, 1);
    const fallback = s.tableAreas[0];
    Store.saveSettings(s);

    const list = Store.getTables();
    list.forEach((t) => { if (t.area === oldName) t.area = fallback; });
    Store.saveTables(list);
    openManageAreasModal();
    render();
  }

  function openPosTableMap() {
    App.navigate("pos");
    if (window.AppPages.pos) window.AppPages.pos.setSubView("tables");
  }

  function render() {
    const allTables = Store.getTables();
    const tableOrders = Store.getTableOrders();
    const areas = ["Tất cả", ...getAreas()];

    const filtered = allTables.filter((t) => {
      if (state.areaFilter !== "Tất cả" && t.area !== state.areaFilter) return false;
      if (!Utils.matchesQuery(`${t.name || ""} ${t.area || ""} ${t.note || ""}`, state.search)) return false;
      return true;
    });

    const occupiedCount = allTables.filter((t) => {
      const ord = tableOrders[t.id];
      return ord && Array.isArray(ord.items) && ord.items.length > 0;
    }).length;

    document.getElementById("main-content").innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <input id="tb-search-input" class="input" style="width:220px;" placeholder="🔍 Tìm tên bàn, vị trí..." value="${Utils.escapeHtml(state.search)}" oninput="AppPages.tables.setSearch(this.value)" />
            <select class="select filter-select" onchange="AppPages.tables.setAreaFilter(this.value)">
              ${areas.map((a) => `<option value="${Utils.escapeHtml(a)}" ${state.areaFilter === a ? "selected" : ""}>Khu vực: ${Utils.escapeHtml(a)}</option>`).join("")}
            </select>
            <button class="btn btn-outline btn-sm" onclick="AppPages.tables.openManageAreasModal()">🏷️ Khu vực</button>
          </div>
          <div class="toolbar-group">
            <span class="badge badge-info">Tổng: ${allTables.length} bàn • Đang ngồi: ${occupiedCount}</span>
            <button class="btn btn-outline btn-sm" onclick="AppPages.tables.openPosTableMap()">🧾 Xem bên Bán hàng</button>
            <button class="btn btn-soft btn-sm" onclick="AppPages.tables.openBatchModal()">⚡ Tạo nhiều bàn</button>
            <button class="btn btn-primary" onclick="AppPages.tables.openTableModal()">+ Thêm bàn</button>
          </div>
        </div>
      </div>

      ${allTables.length === 0
        ? `<div class="empty-state">
            <div class="empty-icon">🪑</div>
            <div class="empty-title">Chưa thiết lập sơ đồ bàn</div>
            <div class="empty-desc">Tạo danh sách bàn theo khu vực (Trong nhà, Ngoài trời...) để theo dõi thời gian khách ngồi và check món ngay tại trang Bán hàng.</div>
            <div class="toolbar-group" style="justify-content:center;">
              <button class="btn btn-primary" onclick="AppPages.tables.openBatchModal()">⚡ Tạo nhanh hàng loạt bàn</button>
              <button class="btn btn-outline" onclick="AppPages.tables.openTableModal()">+ Thêm từng bàn</button>
            </div>
          </div>`
        : `<div class="table-setup-grid">
            ${filtered.map((t) => {
              const globalIdx = allTables.findIndex((x) => x.id === t.id);
              const ord = tableOrders[t.id];
              const isBusy = ord && Array.isArray(ord.items) && ord.items.length > 0;
              return `
                <div class="table-setup-card ${isBusy ? "busy" : ""}">
                  <div class="table-setup-top">
                    <div>
                      <div class="table-setup-name">${Utils.escapeHtml(t.name)}</div>
                      <div class="text-muted" style="font-size:12px;">${Utils.escapeHtml(t.area || "Trong nhà")} • ${t.seats || 4} chỗ</div>
                    </div>
                    <span class="badge ${isBusy ? "badge-warning" : "badge-success"}">${isBusy ? "Đang ngồi" : "Trống"}</span>
                  </div>
                  ${t.note ? `<div class="text-muted" style="font-size:12px;">📝 ${Utils.escapeHtml(t.note)}</div>` : ""}
                  <div class="table-setup-actions">
                    <div>
                      <button class="btn btn-outline btn-sm" onclick="AppPages.tables.moveTable('${t.id}', -1)" ${globalIdx === 0 ? "disabled" : ""} title="Chuyển lên">◀</button>
                      <button class="btn btn-outline btn-sm" onclick="AppPages.tables.moveTable('${t.id}', 1)" ${globalIdx === allTables.length - 1 ? "disabled" : ""} title="Chuyển xuống">▶</button>
                    </div>
                    <div class="toolbar-group">
                      <button class="btn btn-outline btn-sm" onclick="AppPages.tables.openTableModal('${t.id}')">Sửa</button>
                      <button class="btn btn-outline btn-sm text-danger" onclick="AppPages.tables.deleteTable('${t.id}')">Xóa</button>
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>`
      }
    `;
  }

  return {
    title: "Thiết lập sơ đồ bàn",
    subtitle: "Tạo bàn, sắp xếp khu vực phục vụ để theo dõi thời gian ngồi & check món ở trang Bán hàng",
    render,
    openAreaDropdown,
    closeAreaDropdown,
    filterAreaDropdown,
    selectAreaOption,
    openTableModal,
    saveTable,
    openBatchModal,
    createBatchTables,
    moveTable,
    deleteTable,
    openManageAreasModal,
    addArea,
    renameArea,
    deleteArea,
    openPosTableMap,
    setSearch(v) { state.search = v; Utils.preserveFocus(render); },
    setAreaFilter(v) { state.areaFilter = v; render(); }
  };
})();
