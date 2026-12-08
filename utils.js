/* ==========================================================================
   UTILS.JS - TIỆN ÍCH DÙNG CHUNG & QUY ĐỔI ĐƠN VỊ ĐO LƯỜNG (GRAM, KG, ML, LÍT)
   ========================================================================== */
window.Utils = {
  formatMoney(amount) {
    const num = Math.round(Number(amount) || 0);
    return num.toLocaleString("vi-VN") + "đ";
  },

  formatNumber(num) {
    return (Number(num) || 0).toLocaleString("vi-VN");
  },

  formatQty(num) {
    const n = Number(num) || 0;
    return Number(n.toFixed(4)).toLocaleString("vi-VN", { maximumFractionDigits: 4 });
  },

  // Chuẩn hóa tiếng Việt không dấu để tìm kiếm nhanh (vd: "dau an" -> khớp "Dầu ăn")
  normalizeText(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .trim();
  },

  matchesQuery(haystack, query) {
    const q = this.normalizeText(query);
    if (!q) return true;
    const text = this.normalizeText(haystack);
    return q.split(/\s+/).every((word) => text.includes(word));
  },

  escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  todayKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  },

  formatDateTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const yy = d.getFullYear();
    return `${hh}:${mm} ${dd}/${mo}/${yy}`;
  },

  formatTimeOnly(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  },

  formatElapsedTime(isoStr) {
    if (!isoStr) return "";
    const start = new Date(isoStr).getTime();
    if (isNaN(start)) return "";
    const mins = Math.max(0, Math.floor((Date.now() - start) / 60000));
    if (mins < 1) return "Vừa vào";
    if (mins < 60) return `${mins} phút`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}g ${m}p` : `${h} giờ`;
  },

  formatDateVN(dateKey) {
    if (!dateKey || !dateKey.includes("-")) return dateKey || "";
    const [y, m, d] = dateKey.split("-");
    return `${d}/${m}/${y}`;
  },

  generateId(prefix = "ID") {
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `${prefix}${Date.now().toString().slice(-6)}${rand}`;
  },

  generateInvoiceCode() {
    const d = new Date();
    const ymd = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rand = String(Math.floor(1000 + Math.random() * 9000));
    return `HD${ymd}-${rand}`;
  },

  toast(message, type = "default") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 220);
    }, 3000);
  },

  // =========================================================================
  // BỘ QUY ĐỔI ĐƠN VỊ ĐO LƯỜNG (KHO HÀNG <-> CÔNG THỨC MÓN ĂN)
  // Ví dụ: Kho lưu "kg", món dùng "200 g" => tự quy đổi trừ 0.2 kg
  //        Kho lưu "lít", món dùng "15 ml" => tự quy đổi trừ 0.015 lít
  // =========================================================================
  normalizeUnit(unit) {
    const raw = String(unit || "").trim().toLowerCase();
    if (["g", "gr", "gram", "gam"].includes(raw)) return "g";
    if (["kg", "kí", "ký", "kilogram"].includes(raw)) return "kg";
    if (["lạng", "lang"].includes(raw)) return "lạng";
    if (["ml", "mililit", "mililít"].includes(raw)) return "ml";
    if (["l", "lit", "lít"].includes(raw)) return "lít";
    return raw;
  },

  getUnitFamily(unit) {
    const u = this.normalizeUnit(unit);
    if (["g", "kg", "lạng"].includes(u)) return "weight";
    if (["ml", "lít"].includes(u)) return "volume";
    return "other";
  },

  getCompatibleUnits(invUnit) {
    const family = this.getUnitFamily(invUnit);
    if (family === "weight") return ["g", "kg", "lạng"];
    if (family === "volume") return ["ml", "lít"];
    return [invUnit || "đơn vị"];
  },

  getDefaultRecipeUnit(invUnit) {
    const family = this.getUnitFamily(invUnit);
    if (family === "weight") return "g";
    if (family === "volume") return "ml";
    return invUnit || "";
  },

  convertUnit(amount, fromUnit, toUnit) {
    const val = Number(amount) || 0;
    const f = this.normalizeUnit(fromUnit);
    const t = this.normalizeUnit(toUnit);
    if (!f || !t || f === t) {
      return { ok: true, value: val };
    }
    const weightToGram = { g: 1, "lạng": 100, kg: 1000 };
    if (weightToGram[f] && weightToGram[t]) {
      return { ok: true, value: +((val * weightToGram[f]) / weightToGram[t]).toFixed(6) };
    }
    const volToMl = { ml: 1, "lít": 1000 };
    if (volToMl[f] && volToMl[t]) {
      return { ok: true, value: +((val * volToMl[f]) / volToMl[t]).toFixed(6) };
    }
    return { ok: false, value: val };
  },

  // Tính giá vốn & số phần tối đa có thể làm từ công thức món ăn
  evaluateRecipe(recipe, inventoryList) {
    if (!Array.isArray(recipe) || !recipe.length) {
      return { hasRecipe: false, estimatedCost: 0, maxServings: null, details: [] };
    }
    const invMap = new Map(inventoryList.map((i) => [i.id, i]));
    let estimatedCost = 0;
    let maxServings = Infinity;
    const details = [];

    recipe.forEach((row) => {
      const inv = invMap.get(row.invId);
      const qty = Number(row.qty) || 0;
      if (!inv || qty <= 0) return;

      const conv = this.convertUnit(qty, row.unit || inv.unit, inv.unit);
      const deductQty = conv.value;
      const lineCost = deductQty * (Number(inv.importPrice) || 0);
      estimatedCost += lineCost;

      if (deductQty > 0) {
        const possible = Math.floor((Math.max(0, Number(inv.qty) || 0) + 1e-9) / deductQty);
        if (possible < maxServings) maxServings = possible;
      }

      details.push({
        invId: inv.id,
        invCode: inv.code,
        invName: inv.name,
        recipeQty: qty,
        recipeUnit: row.unit || inv.unit,
        deductQty,
        invUnit: inv.unit,
        lineCost,
        currentStock: Number(inv.qty) || 0
      });
    });

    return {
      hasRecipe: details.length > 0,
      estimatedCost: Math.round(estimatedCost),
      maxServings: details.length > 0 && maxServings !== Infinity ? maxServings : null,
      details
    };
  },

  // Nén ảnh tải từ máy tính để tiết kiệm bộ nhớ localStorage và tương thích Excel
  compressImageFile(file, maxSize = 260, quality = 0.65) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let { width, height } = img;
          if (width > height && width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else if (height > maxSize) {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  buildVietQRUrl(settings, amount, description) {
    if (!settings.bankId || !settings.bankAccount) return "";
    const bank = encodeURIComponent(settings.bankId.trim());
    const acc = encodeURIComponent(settings.bankAccount.trim());
    const name = encodeURIComponent((settings.bankOwner || "").trim());
    const info = encodeURIComponent((description || "Thanh toan").trim());
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    return `https://img.vietqr.io/image/${bank}-${acc}-compact2.png?amount=${amt}&addInfo=${info}&accountName=${name}`;
  },

  preserveFocus(renderFn) {
    const active = document.activeElement;
    const id = active && active.id ? active.id : null;
    const selStart = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const selEnd = active && typeof active.selectionEnd === "number" ? active.selectionEnd : null;
    renderFn();
    if (id) {
      const next = document.getElementById(id);
      if (next) {
        next.focus();
        if (selStart !== null && next.type !== "number" && typeof next.setSelectionRange === "function") {
          try { next.setSelectionRange(selStart, selEnd); } catch (_) {}
        }
      }
    }
  }
};
