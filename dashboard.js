/* ==========================================================================
   DASHBOARD.JS - TRANG QUẢN LÍ TỔNG QUAN CỬA HÀNG
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.AppPages.dashboard = (function () {
  const state = {
    range: "7d" // today | 7d | month | all
  };

  function filterByRange(invoices) {
    const now = new Date();
    const today = Utils.todayKey(now);
    const monthPrefix = today.slice(0, 7);

    return invoices.filter((inv) => {
      if (inv.status === "Đã hủy") return false;
      if (state.range === "today") return inv.dateKey === today;
      if (state.range === "month") return (inv.dateKey || "").startsWith(monthPrefix);
      if (state.range === "7d") {
        const diffDays = (now - new Date(inv.createdAt)) / (1000 * 60 * 60 * 24);
        return diffDays <= 7;
      }
      return true;
    });
  }

  function getLast7DaysChart(allInvoices) {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = Utils.todayKey(d);
      const rev = allInvoices
        .filter((inv) => inv.status !== "Đã hủy" && inv.dateKey === key)
        .reduce((s, inv) => s + (Number(inv.total) || 0), 0);
      days.push({
        label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
        value: rev
      });
    }
    return days;
  }

  function render() {
    const allInvoices = Store.getInvoices();
    const filtered = filterByRange(allInvoices);
    const menu = Store.getMenu();
    const inventory = Store.getInventory();
    const meta = Store.getMeta();

    const revenue = filtered.reduce((s, i) => s + (Number(i.total) || 0), 0);
    const totalCost = filtered.reduce((s, i) => s + (Number(i.totalCost) || 0), 0);
    const profit = revenue - totalCost;
    const lowStock = inventory.filter((item) => Number(item.qty) <= Number(item.minQty || 0));

    // Top món bán chạy
    const itemMap = {};
    filtered.forEach((inv) => {
      (inv.items || []).forEach((it) => {
        if (!itemMap[it.name]) itemMap[it.name] = { name: it.name, qty: 0, rev: 0 };
        itemMap[it.name].qty += Number(it.qty) || 0;
        itemMap[it.name].rev += (Number(it.price) || 0) * (Number(it.qty) || 0);
      });
    });
    const topItems = Object.values(itemMap).sort((a, b) => b.rev - a.rev).slice(0, 6);

    const chartData = getLast7DaysChart(allInvoices);
    const maxVal = Math.max(...chartData.map((d) => d.value), 1);

    document.getElementById("main-content").innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <select class="select filter-select" onchange="AppPages.dashboard.setRange(this.value)" title="Lọc thời gian thống kê">
            ${[
              ["today", "Hôm nay"],
              ["7d", "7 ngày qua"],
              ["month", "Tháng này"],
              ["all", "Toàn thời gian"]
            ].map(([key, label]) => `
              <option value="${key}" ${state.range === key ? "selected" : ""}>Thời gian: ${label}</option>
            `).join("")}
          </select>
        </div>
        <div class="toolbar-group">
          <button class="btn btn-outline btn-sm" onclick="App.navigate('backup')">
            📥 Backup Excel ${meta.lastBackupAt ? `(Gần nhất: ${Utils.formatDateTime(meta.lastBackupAt)})` : "(Chưa backup)"}
          </button>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('pos')">🧾 Mở quầy bán hàng</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label"><span>Doanh thu</span><span>💰</span></div>
          <div class="kpi-value text-success">${Utils.formatMoney(revenue)}</div>
          <div class="kpi-sub">${filtered.length} hóa đơn hoàn thành</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Lợi nhuận ước tính</span><span>📈</span></div>
          <div class="kpi-value">${Utils.formatMoney(profit)}</div>
          <div class="kpi-sub">Dựa trên giá vốn trong thực đơn</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Thực đơn hiện có</span><span>🍜</span></div>
          <div class="kpi-value">${menu.length} món</div>
          <div class="kpi-sub">Đang bán: ${menu.filter((m) => m.available !== false).length} món</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label"><span>Cảnh báo kho hàng</span><span>📦</span></div>
          <div class="kpi-value ${lowStock.length ? "text-danger" : ""}">${lowStock.length} mặt hàng</div>
          <div class="kpi-sub">Tổng mã hàng trong kho: ${inventory.length}</div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <div class="card-header">
            <div class="card-title">📊 Biểu đồ doanh thu 7 ngày gần nhất</div>
          </div>
          <div class="bar-chart">
            ${chartData.map((d) => {
              const pct = Math.round((d.value / maxVal) * 100);
              return `
                <div class="bar-col" title="${d.label}: ${Utils.formatMoney(d.value)}">
                  <div class="bar-val">${d.value > 0 ? Math.round(d.value / 1000) + "k" : "0"}</div>
                  <div class="bar-fill" style="height:${Math.max(4, pct)}%;"></div>
                  <div class="bar-label">${d.label}</div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title">🏆 Top món bán chạy</div>
          </div>
          ${topItems.length === 0
            ? `<div class="text-center text-muted" style="padding:40px 10px;">Chưa có dữ liệu bán hàng trong giai đoạn này.</div>`
            : `<table class="data-table">
                <thead><tr><th>Món</th><th class="text-center">SL</th><th class="text-right">Doanh thu</th></tr></thead>
                <tbody>
                  ${topItems.map((it) => `
                    <tr>
                      <td class="font-bold">${Utils.escapeHtml(it.name)}</td>
                      <td class="text-center"><span class="badge badge-info">${it.qty}</span></td>
                      <td class="text-right font-bold">${Utils.formatMoney(it.rev)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>`
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">⚠️ Hàng hóa sắp hết / Cần nhập thêm</div>
          <button class="btn btn-outline btn-sm" onclick="App.navigate('inventory')">Đi tới kho hàng →</button>
        </div>
        ${lowStock.length === 0
          ? `<div class="text-muted">Hiện chưa có mặt hàng nào dưới mức cảnh báo tồn kho tối thiểu.</div>`
          : `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Mã</th><th>Tên hàng hóa</th><th>Đơn vị</th><th class="text-right">Tồn hiện tại</th><th class="text-right">Mức tối thiểu</th></tr></thead>
                <tbody>
                  ${lowStock.map((it) => `
                    <tr>
                      <td>${Utils.escapeHtml(it.code)}</td>
                      <td class="font-bold">${Utils.escapeHtml(it.name)}</td>
                      <td>${Utils.escapeHtml(it.unit)}</td>
                      <td class="text-right font-bold text-danger">${Utils.formatQty(it.qty)}</td>
                      <td class="text-right">${Utils.formatQty(it.minQty || 0)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>`
        }
      </div>
    `;
  }

  return {
    title: "Trang quản lí",
    subtitle: "Tổng quan doanh thu, lợi nhuận, món bán chạy & tình trạng kho",
    render,
    setRange(r) {
      state.range = r;
      render();
    }
  };
})();
