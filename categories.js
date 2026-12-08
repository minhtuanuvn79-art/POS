/* ==========================================================================
   CATEGORIES.JS - TRANG QUẢN LÍ DANH MỤC PHÂN NHÓM THỰC ĐƠN & HÀNG HÓA
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.categories = (function () {
  const state = {
    tab: "menu", // "menu" | "inventory"
    newMenuCat: "",
    newInvGroup: ""
  };

  function getMenuCounts() {
    const map = {};
    Store.getMenu().forEach((m) => {
      const key = m.category || "";
      map[key] = (map[key] || 0) + 1;
    });
    return map;
  }

  function getInvCounts() {
    const map = {};
    Store.getInventory().forEach((it) => {
      const key = it.group || "";
      map[key] = (map[key] || 0) + 1;
    });
    return map;
  }

  function addCategory(type) {
    const inputId = type === "menu" ? "cat-new-menu-input" : "cat-new-inv-input";
    const inp = document.getElementById(inputId);
    const name = (inp ? inp.value : "").trim();
    if (!name) {
      Utils.toast("Vui lòng nhập tên danh mục / nhóm mới", "warning");
      return;
    }

    const s = Store.getSettings();
    const listKey = type === "menu" ? "categories" : "inventoryGroups";
    const current = [...(s[listKey] || [])];

    if (current.some((c) => c.toLowerCase() === name.toLowerCase())) {
      Utils.toast(`"${name}" đã tồn tại rồi!`, "warning");
      return;
    }

    current.push(name);
    s[listKey] = current;
    Store.saveSettings(s);

    if (type === "menu") state.newMenuCat = "";
    else state.newInvGroup = "";

    Utils.toast(`Đã thêm ${type === "menu" ? "danh mục thực đơn" : "nhóm hàng hóa"} "${name}"`, "success");
    render();
  }

  function renameCategory(type, index) {
    const s = Store.getSettings();
    const listKey = type === "menu" ? "categories" : "inventoryGroups";
    const current = [...(s[listKey] || [])];
    const oldName = current[index];
    if (!oldName) return;

    const newName = prompt(`Đổi tên "${oldName}" thành:`, oldName);
    if (newName === null) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      Utils.toast("Tên không được để trống", "warning");
      return;
    }
    if (trimmed.toLowerCase() !== oldName.toLowerCase() && current.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      Utils.toast(`Tên "${trimmed}" đã bị trùng!`, "warning");
      return;
    }

    current[index] = trimmed;
    s[listKey] = current;
    Store.saveSettings(s);

    // Đồng bộ cập nhật tên nhóm cho toàn bộ món / hàng hóa đang thuộc nhóm cũ
    if (type === "menu") {
      const menu = Store.getMenu();
      let changed = 0;
      menu.forEach((m) => {
        if (m.category === oldName) {
          m.category = trimmed;
          changed++;
        }
      });
      if (changed > 0) Store.saveMenu(menu);
    } else {
      const inv = Store.getInventory();
      let changed = 0;
      inv.forEach((it) => {
        if (it.group === oldName) {
          it.group = trimmed;
          changed++;
        }
      });
      if (changed > 0) Store.saveInventory(inv);
    }

    Utils.toast(`Đã đổi tên "${oldName}" → "${trimmed}"`, "success");
    render();
  }

  function moveCategory(type, index, dir) {
    const s = Store.getSettings();
    const listKey = type === "menu" ? "categories" : "inventoryGroups";
    const current = [...(s[listKey] || [])];
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= current.length) return;

    const tmp = current[index];
    current[index] = current[targetIdx];
    current[targetIdx] = tmp;

    s[listKey] = current;
    Store.saveSettings(s);
    render();
  }

  function deleteCategory(type, index) {
    const s = Store.getSettings();
    const listKey = type === "menu" ? "categories" : "inventoryGroups";
    const current = [...(s[listKey] || [])];
    const targetName = current[index];
    if (!targetName) return;

    if (current.length <= 1) {
      Utils.toast("Cần giữ lại ít nhất 1 danh mục / nhóm!", "warning");
      return;
    }

    const counts = type === "menu" ? getMenuCounts() : getInvCounts();
    const usedCount = counts[targetName] || 0;
    const fallbackName = current.find((c, i) => i !== index && c.toLowerCase() === "khác") || current.find((_, i) => i !== index);

    const msg = usedCount > 0
      ? `Đang có ${usedCount} ${type === "menu" ? "món ăn" : "mặt hàng"} thuộc "${targetName}". Nếu xóa, chúng sẽ tự chuyển sang nhóm "${fallbackName}". Tiếp tục?`
      : `Xóa "${targetName}" khỏi danh sách?`;

    if (!confirm(msg)) return;

    current.splice(index, 1);
    s[listKey] = current;
    Store.saveSettings(s);

    if (usedCount > 0) {
      if (type === "menu") {
        const menu = Store.getMenu();
        menu.forEach((m) => { if (m.category === targetName) m.category = fallbackName; });
        Store.saveMenu(menu);
      } else {
        const inv = Store.getInventory();
        inv.forEach((it) => { if (it.group === targetName) it.group = fallbackName; });
        Store.saveInventory(inv);
      }
    }

    Utils.toast(`Đã xóa "${targetName}"`, "success");
    render();
  }

  function filterQuickAssignList(query) {
    document.querySelectorAll(".assign-row").forEach((el) => {
      const hay = el.getAttribute("data-search") || "";
      el.classList.toggle("hidden", !Utils.matchesQuery(hay, query));
    });
  }

  function openQuickAssignModal(type, categoryName) {
    const isMenu = type === "menu";
    const list = isMenu ? Store.getMenu() : Store.getInventory();
    if (!list.length) {
      Utils.toast(isMenu ? "Thực đơn hiện đang trống, hãy thêm món trước" : "Kho hàng hiện đang trống, hãy thêm hàng hóa trước", "warning");
      return;
    }

    App.openModal({
      title: `Gán ${isMenu ? "món" : "hàng hóa"} vào ${isMenu ? "danh mục" : "nhóm"} "${categoryName}"`,
      body: `
        <input class="input" style="margin-bottom:10px;" placeholder="🔍 Gõ tên hoặc mã để tìm nhanh (không dấu được)..." oninput="AppPages.categories.filterQuickAssignList(this.value)" />
        <div style="max-height:340px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
          ${list.map((it) => {
            const currentGrp = isMenu ? it.category : it.group;
            const searchStr = `${it.name || ""} ${it.code || ""} ${currentGrp || ""}`;
            return `
              <label class="assign-row" data-search="${Utils.escapeHtml(searchStr)}" style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border:1px solid var(--border);border-radius:8px;cursor:pointer;">
                <span style="display:flex;align-items:center;gap:8px;">
                  <input type="checkbox" class="assign-chk" value="${it.id}" ${currentGrp === categoryName ? "checked" : ""} />
                  <span class="font-bold">${Utils.escapeHtml(it.name)}</span>
                </span>
                <span class="badge badge-neutral">${Utils.escapeHtml(currentGrp || "Chưa phân loại")}</span>
              </label>
            `;
          }).join("")}
        </div>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AppPages.categories.saveQuickAssign('${type}', '${Utils.escapeHtml(categoryName)}')">Lưu phân nhóm</button>
      `
    });
  }

  function saveQuickAssign(type, categoryName) {
    const checkedIds = new Set(
      Array.from(document.querySelectorAll(".assign-chk:checked")).map((el) => el.value)
    );

    if (type === "menu") {
      const list = Store.getMenu();
      list.forEach((m) => {
        if (checkedIds.has(m.id)) m.category = categoryName;
      });
      Store.saveMenu(list);
    } else {
      const list = Store.getInventory();
      list.forEach((it) => {
        if (checkedIds.has(it.id)) it.group = categoryName;
      });
      Store.saveInventory(list);
    }

    App.closeModal();
    Utils.toast(`Đã phân nhóm vào "${categoryName}"`, "success");
    render();
  }

  function renderPanel(type) {
    const s = Store.getSettings();
    const isMenu = type === "menu";
    const items = isMenu ? s.categories : s.inventoryGroups;
    const counts = isMenu ? getMenuCounts() : getInvCounts();
    const inputId = isMenu ? "cat-new-menu-input" : "cat-new-inv-input";
    const inputVal = isMenu ? state.newMenuCat : state.newInvGroup;
    const placeholder = isMenu
      ? "VD: Cơm văn phòng, Mì xào, Trà trái cây, Đồ ăn vặt..."
      : "VD: Thịt & Hải sản, Rau củ, Gia vị, Sữa & Trà, Ly & Hộp...";

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-header">
          <div>
            <div class="card-title">${isMenu ? "🍜 Danh mục phân nhóm Thực đơn (hiển thị trên quầy Bán hàng)" : "📦 Nhóm phân loại Hàng hóa / Nguyên liệu trong Kho"}</div>
            <div class="form-hint">Thêm, đổi tên, sắp xếp thứ tự hoặc gán nhanh nhiều ${isMenu ? "món ăn" : "hàng hóa"} vào nhóm.</div>
          </div>
        </div>
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group" style="flex:1;max-width:520px;">
            <input id="${inputId}" class="input" placeholder="${placeholder}" value="${Utils.escapeHtml(inputVal)}"
              oninput="AppPages.categories.setInput('${type}', this.value)"
              onkeydown="if(event.key==='Enter'){ event.preventDefault(); AppPages.categories.addCategory('${type}'); }" />
          </div>
          <button class="btn btn-primary" onclick="AppPages.categories.addCategory('${type}')">+ Thêm ${isMenu ? "danh mục" : "nhóm hàng"}</button>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:60px;" class="text-center">STT</th>
                <th>Tên ${isMenu ? "danh mục thực đơn" : "nhóm hàng hóa"}</th>
                <th class="text-center">Số lượng đang gán</th>
                <th class="text-right">Sắp xếp & Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((name, idx) => {
                const cnt = counts[name] || 0;
                return `
                  <tr>
                    <td class="text-center text-muted">${idx + 1}</td>
                    <td class="font-bold">${Utils.escapeHtml(name)}</td>
                    <td class="text-center">
                      <span class="badge ${cnt > 0 ? "badge-info" : "badge-neutral"}">${cnt} ${isMenu ? "món" : "mặt hàng"}</span>
                    </td>
                    <td class="text-right" style="white-space:nowrap;">
                      <button class="btn btn-outline btn-sm" onclick="AppPages.categories.moveCategory('${type}', ${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Đưa lên">▲</button>
                      <button class="btn btn-outline btn-sm" onclick="AppPages.categories.moveCategory('${type}', ${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""} title="Đưa xuống">▼</button>
                      <button class="btn btn-soft btn-sm" onclick="AppPages.categories.openQuickAssignModal('${type}', '${Utils.escapeHtml(name)}')">Gán nhanh</button>
                      <button class="btn btn-outline btn-sm" onclick="AppPages.categories.renameCategory('${type}', ${idx})">Đổi tên</button>
                      <button class="btn btn-outline btn-sm text-danger" onclick="AppPages.categories.deleteCategory('${type}', ${idx})">Xóa</button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function render() {
    const s = Store.getSettings();
    document.getElementById("main-content").innerHTML = `
      <div class="pos-subtabs">
        <button class="pos-subtab ${state.tab === "menu" ? "active" : ""}" onclick="AppPages.categories.setTab('menu')">
          🍜 Danh mục Thực đơn <span class="badge badge-neutral" style="margin-left:4px;">${s.categories.length}</span>
        </button>
        <button class="pos-subtab ${state.tab === "inventory" ? "active" : ""}" onclick="AppPages.categories.setTab('inventory')">
          📦 Nhóm Hàng hóa / Kho <span class="badge badge-neutral" style="margin-left:4px;">${s.inventoryGroups.length}</span>
        </button>
      </div>
      ${renderPanel(state.tab)}
    `;
  }

  return {
    title: "Danh mục phân nhóm",
    subtitle: "Quản lí danh mục thực đơn & phân nhóm hàng hóa trong kho",
    render,
    addCategory,
    renameCategory,
    moveCategory,
    deleteCategory,
    filterQuickAssignList,
    openQuickAssignModal,
    saveQuickAssign,
    setTab(t) { state.tab = t; render(); },
    setInput(type, val) {
      if (type === "menu") state.newMenuCat = val;
      else state.newInvGroup = val;
    }
  };
})();
