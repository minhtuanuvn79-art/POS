/* ==========================================================================
   STORAGE.JS - QUẢN LÍ DỮ LIỆU LOCALSTORAGE (KHÔNG CÓ HÀNG MẪU)
   Hỗ trợ tự động trừ kho theo công thức, phiếu nhập kho, phiếu kiểm kho & danh mục
   ========================================================================== */
window.Store = (function () {
  const KEYS = {
    MENU: "fnb_pos_menu_v1",
    INVENTORY: "fnb_pos_inventory_v1",
    STOCK_LOGS: "fnb_pos_stock_logs_v1",
    STOCK_INS: "fnb_pos_stock_ins_v1",
    STOCKTAKES: "fnb_pos_stocktakes_v1",
    INVOICES: "fnb_pos_invoices_v1",
    TABLES: "fnb_pos_tables_v1",
    TABLE_ORDERS: "fnb_pos_table_orders_v1",
    SETTINGS: "fnb_pos_settings_v1",
    META: "fnb_pos_meta_v1"
  };

  const DEFAULT_SETTINGS = {
    storeName: "Quán Ăn & Nước Uống",
    phone: "",
    address: "",
    defaultShiftFloat: 0,
    defaultShippingFee: 0,
    bankId: "",
    bankAccount: "",
    bankOwner: "",
    keepScreenAwake: true,
    p2pRoomCode: "",
    autoHostP2P: false,
    categories: ["Đồ ăn", "Nước uống", "Topping", "Combo"],
    inventoryGroups: ["Nguyên liệu đồ ăn", "Nguyên liệu pha chế", "Đồ uống đóng chai", "Bao bì / Ly / Ống hút", "Khác"],
    tableAreas: ["Trong nhà", "Ngoài trời", "Tầng 2"]
  };

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return typeof fallback === "function" ? fallback() : JSON.parse(JSON.stringify(fallback));
      return JSON.parse(raw);
    } catch (err) {
      console.error("Lỗi đọc dữ liệu:", key, err);
      return typeof fallback === "function" ? fallback() : JSON.parse(JSON.stringify(fallback));
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.error("Lỗi lưu dữ liệu:", key, err);
      window.Utils.toast("Bộ nhớ trình duyệt đã đầy! Hãy backup Excel và dọn bớt ảnh nặng.", "error");
      return false;
    }
  }

  return {
    KEYS,
    DEFAULT_SETTINGS,

    // --- THỰC ĐƠN (Trống hoàn toàn khi mới khởi tạo) ---
    getMenu() {
      return read(KEYS.MENU, []);
    },
    saveMenu(list) {
      const ok = write(KEYS.MENU, list);
      if (ok && window.P2P && window.P2P.broadcastState) window.P2P.broadcastState();
      return ok;
    },

    // --- KHO HÀNG / HÀNG HÓA (Trống hoàn toàn khi mới khởi tạo) ---
    getInventory() {
      return read(KEYS.INVENTORY, []);
    },
    saveInventory(list) {
      const ok = write(KEYS.INVENTORY, list);
      if (window.App && window.App.updateLowStockBadge) window.App.updateLowStockBadge();
      if (ok && window.P2P && window.P2P.broadcastState) window.P2P.broadcastState();
      return ok;
    },

    // --- LỊCH SỬ NHẬP / XUẤT KHO ---
    getStockLogs() {
      return read(KEYS.STOCK_LOGS, []);
    },
    addStockLog(log) {
      const logs = this.getStockLogs();
      logs.unshift({
        id: Utils.generateId("KL"),
        createdAt: new Date().toISOString(),
        ...log
      });
      if (logs.length > 800) logs.length = 800;
      return write(KEYS.STOCK_LOGS, logs);
    },
    saveStockLogs(list) {
      return write(KEYS.STOCK_LOGS, list);
    },

    // --- PHIẾU NHẬP KHO ---
    getStockIns() {
      return read(KEYS.STOCK_INS, []);
    },
    saveStockIns(list) {
      return write(KEYS.STOCK_INS, list);
    },
    addStockIn(receipt) {
      const list = this.getStockIns();
      list.unshift(receipt);
      return write(KEYS.STOCK_INS, list);
    },

    // --- PHIẾU KIỂM KHO ---
    getStocktakes() {
      return read(KEYS.STOCKTAKES, []);
    },
    saveStocktakes(list) {
      return write(KEYS.STOCKTAKES, list);
    },
    addStocktake(audit) {
      const list = this.getStocktakes();
      list.unshift(audit);
      return write(KEYS.STOCKTAKES, list);
    },

    // --- TỰ ĐỘNG TRỪ KHO THEO CÔNG THỨC KHI THANH TOÁN ĐƠN HÀNG ---
    deductInventoryForOrder(cartItems, invoiceCode) {
      const menuList = this.getMenu();
      const menuMap = new Map(menuList.map((m) => [m.id, m]));
      const inventory = this.getInventory();
      const invMap = new Map(inventory.map((i) => [i.id, i]));

      const usageMap = new Map();
      (cartItems || []).forEach((cartItem) => {
        const menuObj = menuMap.get(cartItem.menuId);
        const recipe = (menuObj && Array.isArray(menuObj.recipe)) ? menuObj.recipe : [];
        if (!recipe.length) return;

        recipe.forEach((ing) => {
          const inv = invMap.get(ing.invId);
          const perServing = Number(ing.qty) || 0;
          if (!inv || perServing <= 0) return;

          const totalRecipeQty = +(perServing * (Number(cartItem.qty) || 0)).toFixed(4);
          const conv = Utils.convertUnit(totalRecipeQty, ing.unit || inv.unit, inv.unit);
          const deductInInvUnit = +(conv.value).toFixed(4);
          if (deductInInvUnit <= 0) return;

          if (!usageMap.has(inv.id)) {
            usageMap.set(inv.id, {
              invId: inv.id,
              invCode: inv.code,
              invName: inv.name,
              invUnit: inv.unit,
              deductInInvUnit: 0,
              recipeParts: []
            });
          }
          const entry = usageMap.get(inv.id);
          entry.deductInInvUnit = +(entry.deductInInvUnit + deductInInvUnit).toFixed(4);
          entry.recipeParts.push(`${cartItem.name} x${cartItem.qty} (${Utils.formatQty(totalRecipeQty)} ${ing.unit || inv.unit})`);
        });
      });

      if (usageMap.size === 0) {
        return { deducted: [], shortages: [] };
      }

      const deducted = [];
      const shortages = [];

      usageMap.forEach((entry) => {
        const inv = invMap.get(entry.invId);
        if (!inv) return;
        const oldQty = Number(inv.qty) || 0;
        const newQty = +(oldQty - entry.deductInInvUnit).toFixed(4);
        const clampedQty = Math.max(0, newQty);

        if (newQty < 0 || clampedQty <= Number(inv.minQty || 0)) {
          shortages.push(`${inv.name} (còn ${Utils.formatQty(clampedQty)} ${inv.unit})`);
        }

        inv.qty = clampedQty;
        inv.updatedAt = new Date().toISOString();

        const record = {
          invId: inv.id,
          invCode: inv.code,
          invName: inv.name,
          invUnit: inv.unit,
          deductInInvUnit: entry.deductInInvUnit,
          recipeSummary: entry.recipeParts.join("; ")
        };
        deducted.push(record);

        this.addStockLog({
          itemCode: inv.code,
          itemName: inv.name,
          type: "Bán hàng",
          delta: -entry.deductInInvUnit,
          afterQty: clampedQty,
          unit: inv.unit,
          note: `HĐ ${invoiceCode}: ${record.recipeSummary}`
        });
      });

      this.saveInventory(inventory);
      return { deducted, shortages };
    },

    // --- HOÀN KHO KHI HỦY HÓA ĐƠN ---
    restoreInventoryForInvoice(invoice) {
      if (!invoice || !Array.isArray(invoice.stockDeducted) || !invoice.stockDeducted.length) return 0;
      const inventory = this.getInventory();
      const invMap = new Map(inventory.map((i) => [i.id, i]));
      let restoredCount = 0;

      invoice.stockDeducted.forEach((rec) => {
        const inv = invMap.get(rec.invId);
        if (!inv) return;
        const qtyBack = Number(rec.deductInInvUnit) || 0;
        if (qtyBack <= 0) return;

        inv.qty = +((Number(inv.qty) || 0) + qtyBack).toFixed(4);
        inv.updatedAt = new Date().toISOString();
        restoredCount += 1;

        this.addStockLog({
          itemCode: inv.code,
          itemName: inv.name,
          type: "Hoàn kho",
          delta: qtyBack,
          afterQty: inv.qty,
          unit: inv.unit,
          note: `Hủy HĐ ${invoice.code}`
        });
      });

      if (restoredCount > 0) this.saveInventory(inventory);
      return restoredCount;
    },

    // --- HÓA ĐƠN (Trống hoàn toàn khi mới khởi tạo) ---
    getInvoices() {
      return read(KEYS.INVOICES, []);
    },
    saveInvoices(list) {
      return write(KEYS.INVOICES, list);
    },
    addInvoice(invoice) {
      const list = this.getInvoices();
      list.unshift(invoice);
      return write(KEYS.INVOICES, list);
    },

    // --- SƠ ĐỒ BÀN & ĐƠN ĐANG NGỒI TẠI BÀN (Trống hoàn toàn khi mới khởi tạo) ---
    getTables() {
      return read(KEYS.TABLES, []);
    },
    saveTables(list) {
      const ok = write(KEYS.TABLES, list);
      if (ok && window.P2P && window.P2P.broadcastState) window.P2P.broadcastState();
      return ok;
    },
    getTableOrders() {
      return read(KEYS.TABLE_ORDERS, {});
    },
    saveTableOrders(map) {
      const ok = write(KEYS.TABLE_ORDERS, map || {});
      if (ok && window.P2P && window.P2P.broadcastState) window.P2P.broadcastState();
      return ok;
    },
    getTableOrder(tableId) {
      const map = this.getTableOrders();
      return map[tableId] || null;
    },
    setTableOrder(tableId, orderData) {
      const map = this.getTableOrders();
      if (!orderData || !Array.isArray(orderData.items) || orderData.items.length === 0) {
        delete map[tableId];
      } else {
        map[tableId] = orderData;
      }
      return this.saveTableOrders(map);
    },
    clearTableOrder(tableId) {
      const map = this.getTableOrders();
      if (map[tableId]) {
        delete map[tableId];
        return this.saveTableOrders(map);
      }
      return true;
    },

    // --- CÀI ĐẶT & DANH MỤC ---
    getSettings() {
      const saved = read(KEYS.SETTINGS, {});
      return {
        ...DEFAULT_SETTINGS,
        ...saved,
        categories: Array.isArray(saved.categories) && saved.categories.length
          ? saved.categories
          : [...DEFAULT_SETTINGS.categories],
        inventoryGroups: Array.isArray(saved.inventoryGroups) && saved.inventoryGroups.length
          ? saved.inventoryGroups
          : [...DEFAULT_SETTINGS.inventoryGroups],
        tableAreas: Array.isArray(saved.tableAreas) && saved.tableAreas.length
          ? saved.tableAreas
          : [...DEFAULT_SETTINGS.tableAreas],
        keepScreenAwake: saved.keepScreenAwake !== false
      };
    },
    saveSettings(settings) {
      const ok = write(KEYS.SETTINGS, settings);
      if (window.App && window.App.applySettingsUI) window.App.applySettingsUI();
      if (ok && window.P2P && window.P2P.broadcastState) window.P2P.broadcastState();
      return ok;
    },

    // --- META ---
    getMeta() {
      return read(KEYS.META, { lastBackupAt: null });
    },
    saveMeta(meta) {
      return write(KEYS.META, { ...this.getMeta(), ...meta });
    },

    getStorageUsageKB() {
      let totalBytes = 0;
      Object.values(KEYS).forEach((k) => {
        const val = localStorage.getItem(k);
        if (val) totalBytes += (k.length + val.length) * 2;
      });
      return (totalBytes / 1024).toFixed(1);
    },

    clearAllData() {
      Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
    }
  };
})();
