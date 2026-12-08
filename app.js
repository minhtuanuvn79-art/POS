/* ==========================================================================
   APP.JS - ĐIỀU HƯỚNG CÁC TRANG, MODAL DÙNG CHUNG & GIỮ SÁNG MÀN HÌNH (WAKE LOCK)
   ========================================================================== */
window.App = (function () {
  let currentPage = "pos";
  let wakeLockSentinel = null;
  let wakeLockSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  let waitingGestureForWake = false;

  function updateWakeButtonUI() {
    const btns = [
      document.getElementById("wake-lock-btn"),
      document.getElementById("staff-wake-btn")
    ].filter(Boolean);
    if (!btns.length) return;
    const enabled = Store.getSettings().keepScreenAwake !== false;

    btns.forEach((btn) => {
      if (!wakeLockSupported) {
        btn.className = "wake-btn unsupported";
        btn.textContent = "☀️ Giữ sáng (N/A)";
        btn.title = "Trình duyệt này chưa hỗ trợ tự giữ sáng màn hình (nên dùng Chrome/Safari mới nhất)";
        return;
      }

      if (enabled && wakeLockSentinel && !wakeLockSentinel.released) {
        btn.className = "wake-btn active";
        btn.textContent = "☀️ Đang giữ sáng";
        btn.title = "Màn hình đang được giữ luôn sáng để không tắt khi bán hàng (bấm để tắt)";
      } else if (enabled) {
        btn.className = "wake-btn pending";
        btn.textContent = "☀️ Chạm giữ sáng";
        btn.title = "Chế độ giữ sáng đang bật - chạm vào màn hình để kích hoạt";
      } else {
        btn.className = "wake-btn";
        btn.textContent = "🌙 Tắt giữ sáng";
        btn.title = "Bấm để bật chế độ giữ màn hình luôn sáng";
      }
    });
  }

  async function requestWakeLock(silent = true) {
    const enabled = Store.getSettings().keepScreenAwake !== false;
    if (!enabled) {
      await releaseWakeLock();
      updateWakeButtonUI();
      return false;
    }
    if (!wakeLockSupported) {
      updateWakeButtonUI();
      return false;
    }
    if (document.visibilityState !== "visible") return false;
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      updateWakeButtonUI();
      return true;
    }

    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      waitingGestureForWake = false;
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
        updateWakeButtonUI();
      });
      updateWakeButtonUI();
      return true;
    } catch (err) {
      // Nhiều trình duyệt điện thoại yêu cầu chạm màn hình 1 lần trước khi cấp Wake Lock
      waitingGestureForWake = true;
      updateWakeButtonUI();
      if (!silent) {
        Utils.toast("Chạm vào màn hình để trình duyệt kích hoạt giữ sáng", "default");
      }
      return false;
    }
  }

  async function releaseWakeLock() {
    waitingGestureForWake = false;
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (_) {}
      wakeLockSentinel = null;
    }
    updateWakeButtonUI();
  }

  async function toggleWakeLock() {
    if (!wakeLockSupported) {
      Utils.toast("Trình duyệt hiện tại chưa hỗ trợ giữ sáng màn hình (hãy mở bằng Chrome / Safari mới nhất)", "warning");
      return;
    }
    const s = Store.getSettings();
    const nextState = !(s.keepScreenAwake !== false);
    s.keepScreenAwake = nextState;
    Store.saveSettings(s);

    if (nextState) {
      const ok = await requestWakeLock(false);
      if (ok) Utils.toast("☀️ Đã bật chế độ luôn sáng màn hình", "success");
    } else {
      await releaseWakeLock();
      Utils.toast("🌙 Đã tắt chế độ giữ sáng màn hình", "default");
    }
    if (currentPage === "settings" && window.AppPages.settings) {
      window.AppPages.settings.render();
    }
  }

  function setupWakeLockLifecycle() {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && Store.getSettings().keepScreenAwake !== false) {
        requestWakeLock(true);
      }
    });

    // Tự động kích hoạt ngay khi người dùng chạm lần đầu nếu trình duyệt chặn tự bật lúc load
    const onFirstGesture = () => {
      if (Store.getSettings().keepScreenAwake !== false && (!wakeLockSentinel || wakeLockSentinel.released)) {
        requestWakeLock(true);
      }
    };
    document.addEventListener("pointerdown", onFirstGesture, { passive: true });
    document.addEventListener("touchstart", onFirstGesture, { passive: true });

    requestWakeLock(true);
  }

  function navigate(pageKey) {
    if (!window.AppPages || !window.AppPages[pageKey]) return;
    currentPage = pageKey;

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.page === pageKey);
    });

    const page = window.AppPages[pageKey];
    document.getElementById("page-title").textContent = page.title || "";
    document.getElementById("page-subtitle").textContent = page.subtitle || "";
    document.getElementById("topbar-actions").innerHTML = "";

    closeSidebar();
    page.render();
  }

  function openModal({ title, body, footer = "", large = false }) {
    const overlay = document.getElementById("modal-overlay");
    const box = document.getElementById("modal-box");
    document.getElementById("modal-title").textContent = title || "";
    document.getElementById("modal-body").innerHTML = body || "";
    document.getElementById("modal-footer").innerHTML = footer || "";
    box.classList.toggle("modal-lg", Boolean(large));
    overlay.classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("modal-overlay").classList.add("hidden");
  }

  function openSidebar() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebar-backdrop").classList.add("open");
  }

  function closeSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebar-backdrop").classList.remove("open");
  }

  function applySettingsUI() {
    const s = Store.getSettings();
    const el = document.getElementById("sidebar-store-name");
    if (el) el.textContent = s.storeName || "Quán Ăn & Nước Uống";
    document.title = `${s.storeName || "POS F&B"} - Quản lí bán hàng`;
    if (s.keepScreenAwake !== false) {
      requestWakeLock(true);
    } else {
      releaseWakeLock();
    }
    updateWakeButtonUI();
  }

  function updateLowStockBadge() {
    const lowCount = Store.getInventory().filter((i) => Number(i.qty) <= Number(i.minQty || 0)).length;
    const badge = document.getElementById("low-stock-badge");
    if (!badge) return;
    badge.textContent = lowCount;
    badge.classList.toggle("hidden", lowCount === 0);
  }

  function startClock() {
    const el = document.getElementById("live-clock");
    const tick = () => {
      if (el) {
        const now = new Date();
        el.textContent = Utils.formatDateTime(now.toISOString());
      }
      // Cập nhật thời gian ngồi của các bàn theo thời gian thực (cả máy chính & máy phụ)
      if (window.P2P && window.P2P.isStaffMode && window.P2P.isStaffMode()) {
        window.P2P.refreshStaffTimers();
      } else if (currentPage === "pos" && window.AppPages.pos && window.AppPages.pos.refreshTableTimers) {
        window.AppPages.pos.refreshTableTimers();
      }
    };
    tick();
    setInterval(tick, 15000);
  }

  function bindGlobalEvents() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.page));
    });

    document.getElementById("open-sidebar-btn").addEventListener("click", openSidebar);
    document.getElementById("close-sidebar-btn").addEventListener("click", closeSidebar);
    document.getElementById("sidebar-backdrop").addEventListener("click", closeSidebar);
    document.getElementById("modal-close-btn").addEventListener("click", closeModal);
    document.getElementById("modal-overlay").addEventListener("click", (e) => {
      if (e.target.id === "modal-overlay") closeModal();
    });

    const wakeBtn = document.getElementById("wake-lock-btn");
    if (wakeBtn) {
      wakeBtn.addEventListener("click", toggleWakeLock);
    }
  }

  function init() {
    applySettingsUI();
    updateLowStockBadge();
    startClock();
    bindGlobalEvents();
    setupWakeLockLifecycle();

    // Nếu mở link quét từ mã QR (?join=MÃ_PHÒNG) -> vào thẳng Chế độ Máy phụ (chỉ xem bàn & order món)
    const params = new URLSearchParams(window.location.search);
    const joinCode = (params.get("join") || "").trim().toUpperCase();
    if (joinCode && window.P2P) {
      window.P2P.enterStaffMode(joinCode);
      return;
    }

    navigate("pos");

    // Tự động bật lại phát kết nối nếu Máy chính đang bật chế độ phát trước đó
    if (Store.getSettings().autoHostP2P && window.P2P) {
      window.P2P.startHost(true);
    }
  }

  document.addEventListener("DOMContentLoaded", init);

  return {
    getCurrentPage: () => currentPage,
    navigate,
    openModal,
    closeModal,
    applySettingsUI,
    updateLowStockBadge,
    updateWakeButtonUI,
    requestWakeLock,
    releaseWakeLock,
    toggleWakeLock
  };
})();
