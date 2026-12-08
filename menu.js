/* ==========================================================================
   MENU.JS - TRANG THỰC ĐƠN, CÔNG THỨC ĐỊNH LƯỢNG (TÌM KIẾM NHANH) & TÍNH NHÁP
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.menu = (function () {
  const state = {
    tab: "list", // "list" | "calc"
    search: "",
    category: "Tất cả",
    pendingImageBase64: "",
    draftRecipe: [], // [{ invId, qty, unit }]
    recipeSearch: "",
    recipeDropdownOpen: false,
    catDropdownOpen: false,
    planSearch: "",
    planQuantities: {}
  };

  function getRecipeSearchMatches() {
    const inventory = Store.getInventory();
    const usedIds = new Set(state.draftRecipe.map((r) => r.invId));
    return inventory.filter((it) => {
      const text = `${it.name || ""} ${it.code || ""} ${it.group || ""}`;
      return Utils.matchesQuery(text, state.recipeSearch);
    }).map((it) => ({
      ...it,
      alreadyAdded: usedIds.has(it.id)
    })).slice(0, 12);
  }

  function renderRecipeDropdownInner() {
    const matches = getRecipeSearchMatches();
    if (!matches.length) {
      return `<div class="search-option-empty">Không tìm thấy nguyên liệu khớp "${Utils.escapeHtml(state.recipeSearch)}"</div>`;
    }
    return matches.map((it) => `
      <div class="search-option" onmousedown="event.preventDefault(); AppPages.menu.selectRecipeIngredient('${it.id}')">
        <div class="search-option-main">
          <div class="search-option-title">${Utils.escapeHtml(it.name)} ${it.alreadyAdded ? '<span class="badge badge-neutral" style="margin-left:4px;">Đã có</span>' : ""}</div>
          <div class="search-option-sub">Mã: ${Utils.escapeHtml(it.code || "—")} • Nhóm: ${Utils.escapeHtml(it.group || "Khác")}</div>
        </div>
        <div class="text-right" style="white-space:nowrap;">
          <div class="font-bold" style="font-size:12.5px;">${Utils.formatQty(it.qty)} ${Utils.escapeHtml(it.unit)}</div>
          <div class="search-option-sub">${Utils.formatMoney(it.importPrice || 0)}/${Utils.escapeHtml(it.unit)}</div>
        </div>
      </div>
    `).join("");
  }

  function renderRecipeEditorHtml() {
    const inventory = Store.getInventory();
    if (!inventory.length) {
      return `
        <div class="recipe-box">
          <div class="recipe-header">
            <div class="font-bold">⚖️ Công thức định lượng nguyên liệu (Tự trừ kho khi bán)</div>
          </div>
          <div class="text-muted" style="font-size:12.5px;margin-bottom:8px;">
            Kho hàng đang trống nên chưa thể chọn nguyên liệu (vd: Gạo/Cơm, Dầu ăn, Thịt, Đường...). Hãy thêm nguyên liệu vào Kho hàng trước rồi quay lại gán công thức nhé.
          </div>
          <button type="button" class="btn btn-outline btn-sm" onclick="App.closeModal(); App.navigate('inventory')">📦 Sang trang Kho hàng thêm nguyên liệu</button>
        </div>
      `;
    }

    const invMap = new Map(inventory.map((i) => [i.id, i]));
    let totalRecipeCost = 0;

    const rowsHtml = state.draftRecipe.length === 0
      ? `<div class="text-muted" style="font-size:12.5px;padding:8px 0;">
           Chưa có nguyên liệu nào. Gõ tên vào ô tìm kiếm bên trên rồi bấm chọn hoặc nhấn <strong>Enter</strong> (vd: gõ <em>gao</em>, <em>dau an</em>).
         </div>`
      : state.draftRecipe.map((row, idx) => {
          const inv = invMap.get(row.invId);
          if (!inv) return "";
          const units = Utils.getCompatibleUnits(inv.unit);
          const chosenUnit = units.includes(row.unit) ? row.unit : units[0];
          const qtyNum = Number(row.qty) || 0;
          const conv = Utils.convertUnit(qtyNum, chosenUnit, inv.unit);
          const lineCost = conv.value * (Number(inv.importPrice) || 0);
          totalRecipeCost += lineCost;

          return `
            <div class="recipe-row">
              <div class="recipe-ing-label">
                <div class="recipe-ing-name">${Utils.escapeHtml(inv.name)}</div>
                <div class="recipe-ing-stock">Kho còn: ${Utils.formatQty(inv.qty)} ${Utils.escapeHtml(inv.unit)}</div>
              </div>
              <input id="rec-qty-${idx}" type="number" min="0" step="any" class="input" placeholder="SL..." value="${row.qty === "" ? "" : row.qty}" oninput="AppPages.menu.updateRecipeRow(${idx}, 'qty', this.value)" />
              <select class="select" onchange="AppPages.menu.updateRecipeRow(${idx}, 'unit', this.value)">
                ${units.map((u) => `<option value="${Utils.escapeHtml(u)}" ${chosenUnit === u ? "selected" : ""}>${Utils.escapeHtml(u)}</option>`).join("")}
              </select>
              <div class="recipe-calc-info">
                Trừ: <strong>${Utils.formatQty(conv.value)} ${Utils.escapeHtml(inv.unit)}</strong><br/>
                Vốn: ${Utils.formatMoney(lineCost)}
              </div>
              <button type="button" class="icon-btn text-danger" title="Xóa nguyên liệu" onclick="AppPages.menu.removeRecipeRow(${idx})">✕</button>
            </div>
          `;
        }).join("");

    return `
      <div class="recipe-box">
        <div class="recipe-header">
          <div>
            <div class="font-bold">⚖️ Công thức định lượng cho 1 phần bán (Tự động trừ kho)</div>
            <div class="form-hint">Hỗ trợ tự quy đổi: <strong>g / lạng ↔ kg</strong> và <strong>ml ↔ lít</strong></div>
          </div>
        </div>

        <div class="search-picker" style="margin-bottom:10px;">
          <input id="rec-search-input" class="input" autocomplete="off"
            placeholder="🔍 Tìm nhanh tên hoặc mã nguyên liệu để thêm (gõ không dấu được)..."
            value="${Utils.escapeHtml(state.recipeSearch)}"
            onfocus="AppPages.menu.openRecipeDropdown()"
            onblur="AppPages.menu.closeRecipeDropdown()"
            oninput="AppPages.menu.onRecipeSearchInput(this.value)"
            onkeydown="if(event.key==='Enter'){ event.preventDefault(); AppPages.menu.pickFirstRecipeMatch(); }" />
          <div id="rec-search-dropdown" class="search-dropdown ${state.recipeDropdownOpen ? "" : "hidden"}">
            ${state.recipeDropdownOpen ? renderRecipeDropdownInner() : ""}
          </div>
        </div>

        <div id="recipe-rows-list">${rowsHtml}</div>

        <div class="recipe-summary-bar">
          <div>
            Giá vốn ước tính từ công thức:
            <strong style="color:var(--primary);">${Utils.formatMoney(totalRecipeCost)}</strong>
          </div>
          ${state.draftRecipe.length > 0 ? `
            <button type="button" class="btn btn-outline btn-sm" onclick="AppPages.menu.applyRecipeCost(${Math.round(totalRecipeCost)})">
              ↳ Áp dụng làm Giá vốn
            </button>
          ` : ""}
        </div>
      </div>
    `;
  }

  function refreshRecipeEditor() {
    const holder = document.getElementById("recipe-editor-holder");
    if (!holder) return;
    Utils.preserveFocus(() => {
      holder.innerHTML = renderRecipeEditorHtml();
    });
  }

  function openRecipeDropdown() {
    state.recipeDropdownOpen = true;
    const dd = document.getElementById("rec-search-dropdown");
    if (dd) {
      dd.innerHTML = renderRecipeDropdownInner();
      dd.classList.remove("hidden");
    }
  }

  function closeRecipeDropdown() {
    state.recipeDropdownOpen = false;
    const dd = document.getElementById("rec-search-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  function onRecipeSearchInput(val) {
    state.recipeSearch = val;
    state.recipeDropdownOpen = true;
    const dd = document.getElementById("rec-search-dropdown");
    if (dd) {
      dd.innerHTML = renderRecipeDropdownInner();
      dd.classList.remove("hidden");
    }
  }

  function pickFirstRecipeMatch() {
    const matches = getRecipeSearchMatches();
    const pick = matches.find((m) => !m.alreadyAdded) || matches[0];
    if (pick) {
      selectRecipeIngredient(pick.id);
    } else {
      Utils.toast("Không tìm thấy nguyên liệu phù hợp", "warning");
    }
  }

  function selectRecipeIngredient(invId) {
    const inv = Store.getInventory().find((i) => i.id === invId);
    if (!inv) return;

    const existingIdx = state.draftRecipe.findIndex((r) => r.invId === invId);
    let focusIdx = existingIdx;
    if (existingIdx !== -1) {
      Utils.toast(`"${inv.name}" đã có trong công thức, hãy nhập số lượng`, "default");
    } else {
      state.draftRecipe.push({
        invId: inv.id,
        qty: "",
        unit: Utils.getDefaultRecipeUnit(inv.unit)
      });
      focusIdx = state.draftRecipe.length - 1;
    }

    state.recipeSearch = "";
    state.recipeDropdownOpen = false;
    const holder = document.getElementById("recipe-editor-holder");
    if (holder) holder.innerHTML = renderRecipeEditorHtml();

    // Focus ngay ô nhập số lượng (gram/ml) để gõ liên tục không cần click chuột
    const qtyEl = document.getElementById(`rec-qty-${focusIdx}`);
    if (qtyEl) qtyEl.focus();
  }

  function removeRecipeRow(idx) {
    state.draftRecipe.splice(idx, 1);
    refreshRecipeEditor();
  }

  function updateRecipeRow(idx, field, val) {
    if (!state.draftRecipe[idx]) return;
    if (field === "unit" || field === "qty") {
      state.draftRecipe[idx][field] = val;
      refreshRecipeEditor();
    }
  }

  function applyRecipeCost(costValue) {
    const costInput = document.getElementById("m-cost");
    if (costInput) {
      costInput.value = costValue;
      Utils.toast(`Đã điền giá vốn ${Utils.formatMoney(costValue)} từ công thức`, "success");
    }
  }

  // --- Combobox tìm nhanh Danh mục thực đơn trong modal thêm/sửa món ---
  function renderCatDropdownInner(query) {
    const s = Store.getSettings();
    const allCats = [...new Set([...s.categories, ...Store.getMenu().map((m) => m.category).filter(Boolean)])];
    const matches = allCats.filter((c) => Utils.matchesQuery(c, query));
    const trimmed = (query || "").trim();
    const exactExists = allCats.some((c) => c.toLowerCase() === trimmed.toLowerCase());

    let html = matches.map((c) => `
      <div class="search-option" onmousedown="event.preventDefault(); AppPages.menu.selectCategoryOption('${Utils.escapeHtml(c)}')">
        <div class="search-option-title">${Utils.escapeHtml(c)}</div>
      </div>
    `).join("");

    if (trimmed && !exactExists) {
      html += `
        <div class="search-option" onmousedown="event.preventDefault(); AppPages.menu.selectCategoryOption('${Utils.escapeHtml(trimmed)}')">
          <div class="search-option-title text-success">+ Tạo & chọn danh mục mới: "${Utils.escapeHtml(trimmed)}"</div>
        </div>
      `;
    }

    if (!html) {
      html = `<div class="search-option-empty">Gõ tên danh mục để tìm hoặc tạo mới</div>`;
    }
    return html;
  }

  function openCatDropdown() {
    const inp = document.getElementById("m-category");
    const dd = document.getElementById("m-cat-dropdown");
    if (!dd) return;
    dd.innerHTML = renderCatDropdownInner(inp ? inp.value : "");
    dd.classList.remove("hidden");
  }

  function closeCatDropdown() {
    const dd = document.getElementById("m-cat-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  function filterCatDropdown(val) {
    const dd = document.getElementById("m-cat-dropdown");
    if (!dd) return;
    dd.innerHTML = renderCatDropdownInner(val);
    dd.classList.remove("hidden");
  }

  function selectCategoryOption(val) {
    const inp = document.getElementById("m-category");
    if (inp) inp.value = val;
    closeCatDropdown();
  }

  function openFormModal(editId = null) {
    const settings = Store.getSettings();
    const list = Store.getMenu();
    const item = editId ? list.find((m) => m.id === editId) : null;
    state.pendingImageBase64 = item ? (item.image || "") : "";
    state.draftRecipe = item && Array.isArray(item.recipe)
      ? JSON.parse(JSON.stringify(item.recipe))
      : [];
    state.recipeSearch = "";
    state.recipeDropdownOpen = false;

    const defaultCat = item ? (item.category || "") : (settings.categories[0] || "");

    App.openModal({
      title: item ? "Chỉnh sửa món & Công thức định lượng" : "Thêm món mới & Công thức định lượng",
      large: true,
      body: `
        <form id="menu-item-form" class="form-grid" onsubmit="return false;">
          <div class="form-group">
            <label class="form-label">Tên món *</label>
            <input id="m-name" class="input" required placeholder="VD: Cơm chiên trứng, Trà sữa..." value="${Utils.escapeHtml(item ? item.name : "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">Mã món (tùy chọn)</label>
            <input id="m-code" class="input" placeholder="Tự tạo nếu để trống" value="${Utils.escapeHtml(item ? item.code : "")}" />
          </div>
          <div class="form-group">
            <label class="form-label">Danh mục (Gõ để tìm nhanh hoặc tạo mới)</label>
            <div class="search-picker">
              <input id="m-category" class="input" autocomplete="off" placeholder="🔍 Gõ tên danh mục..." value="${Utils.escapeHtml(defaultCat)}"
                onfocus="AppPages.menu.openCatDropdown()"
                onblur="AppPages.menu.closeCatDropdown()"
                oninput="AppPages.menu.filterCatDropdown(this.value)" />
              <div id="m-cat-dropdown" class="search-dropdown hidden"></div>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Trạng thái bán</label>
            <select id="m-available" class="select">
              <option value="true" ${!item || item.available !== false ? "selected" : ""}>Đang bán</option>
              <option value="false" ${item && item.available === false ? "selected" : ""}>Tạm hết món</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Giá bán (VNĐ) *</label>
            <input id="m-price" type="number" min="0" step="1000" class="input" required placeholder="VD: 35000" value="${item ? item.price : ""}" />
          </div>
          <div class="form-group">
            <label class="form-label">Giá vốn (VNĐ - tự tính hoặc nhập tay)</label>
            <input id="m-cost" type="number" min="0" step="100" class="input" placeholder="VD: 15000" value="${item ? (item.cost || 0) : ""}" />
          </div>

          <div class="form-group full" id="recipe-editor-holder">
            ${renderRecipeEditorHtml()}
          </div>

          <div class="form-group full">
            <label class="form-label">Hình ảnh món (Dán link ảnh HOẶC chọn từ máy)</label>
            <input id="m-image-url" class="input" placeholder="https://... (để trống nếu không cần ảnh)" value="${Utils.escapeHtml(item && item.image && !item.image.startsWith("data:") ? item.image : "")}" oninput="AppPages.menu.previewUrl(this.value)" />
            <div style="display:flex;align-items:center;gap:10px;margin-top:6px;">
              <input type="file" accept="image/*" onchange="AppPages.menu.handleImageUpload(this)" />
              <div id="m-img-preview" class="menu-thumb-sm">
                ${state.pendingImageBase64 ? `<img src="${Utils.escapeHtml(state.pendingImageBase64)}" />` : "🍜"}
              </div>
            </div>
          </div>
          <div class="form-group full">
            <label class="form-label">Mô tả ngắn</label>
            <textarea id="m-desc" class="textarea" placeholder="Thành phần, size ly, lưu ý...">${Utils.escapeHtml(item ? (item.desc || "") : "")}</textarea>
          </div>
        </form>
      `,
      footer: `
        <button class="btn btn-outline" onclick="App.closeModal()">Hủy</button>
        <button class="btn btn-primary" onclick="AppPages.menu.saveItem(${editId ? `'${editId}'` : "null"})">
          ${item ? "Lưu thay đổi" : "Thêm món"}
        </button>
      `
    });
  }

  async function handleImageUpload(inputEl) {
    const file = inputEl.files && inputEl.files[0];
    if (!file) return;
    try {
      const dataUrl = await Utils.compressImageFile(file);
      state.pendingImageBase64 = dataUrl;
      const preview = document.getElementById("m-img-preview");
      if (preview) preview.innerHTML = `<img src="${dataUrl}" />`;
      const urlInput = document.getElementById("m-image-url");
      if (urlInput) urlInput.value = "";
    } catch (err) {
      Utils.toast("Không thể đọc file ảnh này", "error");
    }
  }

  function previewUrl(url) {
    state.pendingImageBase64 = url.trim();
    const preview = document.getElementById("m-img-preview");
    if (preview) {
      preview.innerHTML = url.trim() ? `<img src="${Utils.escapeHtml(url.trim())}" />` : "🍜";
    }
  }

  function saveItem(editId) {
    const name = document.getElementById("m-name").value.trim();
    const price = Number(document.getElementById("m-price").value);
    const costInputVal = document.getElementById("m-cost").value;
    const category = document.getElementById("m-category").value.trim() || "Khác";
    const available = document.getElementById("m-available").value === "true";
    const desc = document.getElementById("m-desc").value.trim();
    const urlField = document.getElementById("m-image-url").value.trim();
    const image = urlField || state.pendingImageBase64 || "";
    const codeInput = document.getElementById("m-code").value.trim();

    if (!name) {
      Utils.toast("Vui lòng nhập tên món", "warning");
      return;
    }
    if (isNaN(price) || price < 0) {
      Utils.toast("Giá bán không hợp lệ", "warning");
      return;
    }

    // Nếu người dùng gõ danh mục mới thì tự lưu vào danh sách danh mục
    const s = Store.getSettings();
    if (!s.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
      s.categories.push(category);
      Store.saveSettings(s);
    }

    const cleanRecipe = state.draftRecipe
      .filter((r) => r.invId && Number(r.qty) > 0)
      .map((r) => ({
        invId: r.invId,
        qty: Number(r.qty),
        unit: r.unit || ""
      }));

    let cost = Number(costInputVal) || 0;
    if (costInputVal === "" && cleanRecipe.length > 0) {
      cost = Utils.evaluateRecipe(cleanRecipe, Store.getInventory()).estimatedCost;
    }

    const list = Store.getMenu();
    if (editId) {
      const idx = list.findIndex((m) => m.id === editId);
      if (idx !== -1) {
        list[idx] = {
          ...list[idx],
          name,
          code: codeInput || list[idx].code,
          category,
          price,
          cost,
          available,
          image,
          desc,
          recipe: cleanRecipe
        };
      }
      Utils.toast("Đã cập nhật món & công thức thành công", "success");
    } else {
      list.push({
        id: Utils.generateId("MN"),
        code: codeInput || `M${String(list.length + 1).padStart(3, "0")}`,
        name,
        category,
        price,
        cost,
        available,
        image,
        desc,
        recipe: cleanRecipe
      });
      Utils.toast("Đã thêm món mới vào thực đơn", "success");
    }

    Store.saveMenu(list);
    App.closeModal();
    render();
  }

  function toggleAvailable(id) {
    const list = Store.getMenu();
    const item = list.find((m) => m.id === id);
    if (!item) return;
    item.available = item.available === false ? true : false;
    Store.saveMenu(list);
    render();
  }

  function deleteItem(id) {
    if (!confirm("Xóa món này khỏi thực đơn?")) return;
    const list = Store.getMenu().filter((m) => m.id !== id);
    Store.saveMenu(list);
    Utils.toast("Đã xóa món", "success");
    render();
  }

  // =========================================================================
  // TÍNH NHÁP NGUYÊN LIỆU CẦN CHUẨN BỊ THEO SỐ PHẦN DỰ KIẾN
  // =========================================================================
  function computePlanIngredients() {
    const menu = Store.getMenu();
    const inventory = Store.getInventory();
    const invMap = new Map(inventory.map((i) => [i.id, i]));
    const totals = new Map();

    menu.forEach((m) => {
      const servings = Math.max(0, Number(state.planQuantities[m.id]) || 0);
      if (servings <= 0 || !Array.isArray(m.recipe) || !m.recipe.length) return;

      m.recipe.forEach((r) => {
        const inv = invMap.get(r.invId);
        const qtyPer = Number(r.qty) || 0;
        if (!inv || qtyPer <= 0) return;

        const neededRaw = +(qtyPer * servings).toFixed(4);
        const conv = Utils.convertUnit(neededRaw, r.unit || inv.unit, inv.unit);
        const neededInvUnit = +(conv.value).toFixed(4);

        if (!totals.has(inv.id)) {
          totals.set(inv.id, {
            invId: inv.id,
            code: inv.code,
            name: inv.name,
            unit: inv.unit,
            stock: Number(inv.qty) || 0,
            importPrice: Number(inv.importPrice) || 0,
            needed: 0,
            breakdown: []
          });
        }
        const entry = totals.get(inv.id);
        entry.needed = +(entry.needed + neededInvUnit).toFixed(4);
        entry.breakdown.push(`${m.name} (${servings} phần: ${Utils.formatQty(neededRaw)} ${r.unit || inv.unit})`);
      });
    });

    return Array.from(totals.values()).map((e) => {
      const shortage = Math.max(0, +(e.needed - e.stock).toFixed(4));
      const estCost = Math.round(e.needed * e.importPrice);
      const buyCost = Math.round(shortage * e.importPrice);
      return { ...e, shortage, estCost, buyCost };
    });
  }

  function exportPlanExcel() {
    if (typeof XLSX === "undefined") {
      Utils.toast("Không tải được thư viện Excel (kiểm tra kết nối mạng)", "error");
      return;
    }
    const rows = computePlanIngredients();
    if (!rows.length) {
      Utils.toast("Hãy nhập số phần dự kiến cho ít nhất 1 món có công thức", "warning");
      return;
    }
    const wb = XLSX.utils.book_new();
    const data = rows.map((r, i) => ({
      STT: i + 1,
      MaHang: r.code,
      NguyenLieu: r.name,
      CanDung: r.needed,
      TonKhoHienTai: r.stock,
      CanMuaThem: r.shortage,
      DonVi: r.unit,
      ChiPhiUocTinh: r.estCost,
      TienMuaThem: r.buyCost,
      ChiTietMon: r.breakdown.join("; ")
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    ws["!cols"] = [{ wch: 5 }, { wch: 10 }, { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 36 }];
    XLSX.utils.book_append_sheet(wb, ws, "DuTruNguyenLieu");
    XLSX.writeFile(wb, `DuTruNguyenLieu_${Utils.todayKey()}.xlsx`);
    Utils.toast("Đã xuất bảng dự trù nguyên liệu ra Excel!", "success");
  }

  function renderListTab() {
    const list = Store.getMenu();
    const inventory = Store.getInventory();
    const settings = Store.getSettings();
    const categories = ["Tất cả", ...new Set([...settings.categories, ...list.map((m) => m.category).filter(Boolean)])];

    const filtered = list.filter((m) => {
      const okCat = state.category === "Tất cả" || m.category === state.category;
      const okQ = Utils.matchesQuery(`${m.name || ""} ${m.code || ""} ${m.category || ""}`, state.search);
      return okCat && okQ;
    });

    return `
      <div class="card" style="margin-bottom:14px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <input id="menu-search-input" class="input" style="width:260px;" placeholder="🔍 Tìm tên, mã món (không dấu được)..." value="${Utils.escapeHtml(state.search)}" oninput="AppPages.menu.setSearch(this.value)" />
            <select class="select filter-select" onchange="AppPages.menu.setCategory(this.value)" title="Lọc theo danh mục món">
              ${categories.map((c) => `
                <option value="${Utils.escapeHtml(c)}" ${state.category === c ? "selected" : ""}>Danh mục: ${Utils.escapeHtml(c)}</option>
              `).join("")}
            </select>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-outline btn-sm" onclick="App.navigate('inventory')">📦 Kho nguyên liệu (${inventory.length})</button>
            <button class="btn btn-primary" onclick="AppPages.menu.openFormModal()">+ Thêm món mới</button>
          </div>
        </div>
      </div>

      ${list.length === 0
        ? `<div class="empty-state">
            <div class="empty-icon">🍜</div>
            <div class="empty-title">Thực đơn chưa có món nào</div>
            <div class="empty-desc">Thêm món ăn, nước uống và gắn công thức định lượng (gram, ml...) để hệ thống tự động trừ kho nguyên liệu khi bán.</div>
            <button class="btn btn-primary" onclick="AppPages.menu.openFormModal()">+ Thêm món đầu tiên ngay</button>
          </div>`
        : `<div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Món</th>
                    <th>Danh mục</th>
                    <th>Công thức định lượng (trừ kho)</th>
                    <th class="text-right">Giá bán</th>
                    <th class="text-right">Giá vốn</th>
                    <th>Trạng thái</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((m) => {
                    const evalRec = Utils.evaluateRecipe(m.recipe, inventory);
                    const recipeSummary = evalRec.hasRecipe
                      ? evalRec.details.map((d) => `${Utils.escapeHtml(d.invName)}: <strong>${Utils.formatQty(d.recipeQty)} ${Utils.escapeHtml(d.recipeUnit)}</strong>`).join(" • ")
                      : `<span class="text-muted">Chưa cài công thức</span>`;
                    const stockCapHtml = evalRec.hasRecipe && evalRec.maxServings !== null
                      ? `<div class="text-muted" style="font-size:11.5px;margin-top:2px;">Kho đủ làm: <strong class="${evalRec.maxServings <= 0 ? "text-danger" : ""}">${evalRec.maxServings} phần</strong></div>`
                      : "";
                    return `
                      <tr>
                        <td>
                          <div style="display:flex;align-items:center;gap:10px;">
                            <div class="menu-thumb-sm">${m.image ? `<img src="${Utils.escapeHtml(m.image)}" />` : "🍜"}</div>
                            <div>
                              <div class="font-bold">${Utils.escapeHtml(m.name)}</div>
                              <div class="text-muted" style="font-size:11.5px;">Mã: ${Utils.escapeHtml(m.code || "—")}${m.desc ? " • " + Utils.escapeHtml(m.desc) : ""}</div>
                            </div>
                          </div>
                        </td>
                        <td><span class="badge badge-neutral">${Utils.escapeHtml(m.category || "")}</span></td>
                        <td style="max-width:280px;font-size:12.5px;">
                          ${recipeSummary}
                          ${stockCapHtml}
                        </td>
                        <td class="text-right font-bold">${Utils.formatMoney(m.price)}</td>
                        <td class="text-right text-muted">${Utils.formatMoney(m.cost || 0)}</td>
                        <td>
                          <button class="btn btn-sm ${m.available !== false ? "badge-success" : "badge-danger"}" style="border:none;" onclick="AppPages.menu.toggleAvailable('${m.id}')">
                            ${m.available !== false ? "● Đang bán" : "● Tạm hết"}
                          </button>
                        </td>
                        <td class="text-right" style="white-space:nowrap;">
                          <button class="btn btn-outline btn-sm" onclick="AppPages.menu.openFormModal('${m.id}')">Sửa / Công thức</button>
                          <button class="btn btn-outline btn-sm text-danger" onclick="AppPages.menu.deleteItem('${m.id}')">Xóa</button>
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

  function renderCalcTab() {
    const menuWithRecipe = Store.getMenu().filter((m) => Array.isArray(m.recipe) && m.recipe.length > 0);
    if (!menuWithRecipe.length) {
      return `
        <div class="empty-state">
          <div class="empty-icon">⚖️</div>
          <div class="empty-title">Chưa có món nào được cài công thức định lượng</div>
          <div class="empty-desc">Hãy sang tab "Danh sách thực đơn", bấm "Sửa / Công thức" ở từng món và thêm định lượng (gram, ml...) trước để sử dụng bảng tính nháp nguyên liệu.</div>
          <button class="btn btn-primary" onclick="AppPages.menu.setTab('list')">← Quay lại cài công thức món</button>
        </div>
      `;
    }

    const filteredPlanMenu = menuWithRecipe.filter((m) => Utils.matchesQuery(`${m.name || ""} ${m.code || ""}`, state.planSearch));
    const planRows = computePlanIngredients();
    const totalEstCost = planRows.reduce((s, r) => s + r.estCost, 0);
    const totalBuyCost = planRows.reduce((s, r) => s + r.buyCost, 0);

    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">1. Nhập số phần dự kiến bán / nấu</div>
              <div class="form-hint">Ví dụ nhập 50 phần cơm chiên → tự quy đổi ra kg gạo, lít dầu ăn cần dùng</div>
            </div>
            <button class="btn btn-outline btn-sm" onclick="AppPages.menu.clearPlan()">Đặt lại 0</button>
          </div>
          <input id="plan-search-input" class="input" style="margin-bottom:10px;" placeholder="🔍 Tìm nhanh tên món..." value="${Utils.escapeHtml(state.planSearch)}" oninput="AppPages.menu.setPlanSearch(this.value)" />
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Tên món</th><th style="width:120px;">Số phần</th></tr></thead>
              <tbody>
                ${filteredPlanMenu.map((m) => `
                  <tr>
                    <td>
                      <div class="font-bold">${Utils.escapeHtml(m.name)}</div>
                      <div class="text-muted" style="font-size:11.5px;">${m.recipe.length} nguyên liệu</div>
                    </td>
                    <td>
                      <input id="plan-qty-${m.id}" type="number" min="0" step="1" class="input" placeholder="0" value="${state.planQuantities[m.id] || ""}" oninput="AppPages.menu.setPlanQty('${m.id}', this.value)" />
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">2. Nguyên liệu cần chuẩn bị & đối chiếu kho</div>
              <div class="form-hint">Tổng vốn NL: <strong>${Utils.formatMoney(totalEstCost)}</strong> • Cần mua thêm: <strong class="text-danger">${Utils.formatMoney(totalBuyCost)}</strong></div>
            </div>
            <button class="btn btn-outline btn-sm" onclick="AppPages.menu.exportPlanExcel()" ${!planRows.length ? "disabled" : ""}>📥 Xuất Excel</button>
          </div>
          ${planRows.length === 0
            ? `<div class="text-center text-muted" style="padding:36px 12px;">Nhập số phần ở bảng bên trái để xem tổng lượng nguyên liệu cần dùng và lượng còn thiếu so với kho.</div>`
            : `<div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Nguyên liệu</th>
                      <th class="text-right">Cần dùng</th>
                      <th class="text-right">Kho hiện có</th>
                      <th class="text-right">Thiếu / Cần mua</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${planRows.map((r) => `
                      <tr>
                        <td>
                          <div class="font-bold">${Utils.escapeHtml(r.name)}</div>
                          <div class="text-muted" style="font-size:11.5px;">${Utils.escapeHtml(r.breakdown.join(" • "))}</div>
                        </td>
                        <td class="text-right font-bold">${Utils.formatQty(r.needed)} ${Utils.escapeHtml(r.unit)}</td>
                        <td class="text-right">${Utils.formatQty(r.stock)} ${Utils.escapeHtml(r.unit)}</td>
                        <td class="text-right font-bold ${r.shortage > 0 ? "text-danger" : "text-success"}">
                          ${r.shortage > 0 ? `Thiếu ${Utils.formatQty(r.shortage)} ${Utils.escapeHtml(r.unit)}` : "Đủ trong kho"}
                        </td>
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
    document.getElementById("main-content").innerHTML = `
      <div class="pos-subtabs">
        <button class="pos-subtab ${state.tab === "list" ? "active" : ""}" onclick="AppPages.menu.setTab('list')">🍜 Danh sách thực đơn & Công thức</button>
        <button class="pos-subtab ${state.tab === "calc" ? "active" : ""}" onclick="AppPages.menu.setTab('calc')">🧮 Tính nháp nguyên liệu theo số phần</button>
      </div>
      ${state.tab === "list" ? renderListTab() : renderCalcTab()}
    `;
  }

  return {
    title: "Thực đơn & Công thức món",
    subtitle: "Quản lí món ăn, tìm kiếm nhanh nguyên liệu cài công thức & dự trù đi chợ",
    render,
    openFormModal,
    openRecipeDropdown,
    closeRecipeDropdown,
    onRecipeSearchInput,
    pickFirstRecipeMatch,
    selectRecipeIngredient,
    removeRecipeRow,
    updateRecipeRow,
    applyRecipeCost,
    openCatDropdown,
    closeCatDropdown,
    filterCatDropdown,
    selectCategoryOption,
    handleImageUpload,
    previewUrl,
    saveItem,
    toggleAvailable,
    deleteItem,
    exportPlanExcel,
    setTab(t) { state.tab = t; render(); },
    setSearch(v) { state.search = v; Utils.preserveFocus(render); },
    setCategory(c) { state.category = c; render(); },
    setPlanSearch(v) { state.planSearch = v; Utils.preserveFocus(render); },
    setPlanQty(menuId, val) {
      state.planQuantities[menuId] = val === "" ? 0 : Math.max(0, Number(val) || 0);
      Utils.preserveFocus(render);
    },
    clearPlan() {
      state.planQuantities = {};
      render();
    }
  };
})();
