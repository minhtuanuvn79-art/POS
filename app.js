/* ==========================================================================
   APP.JS - ĐIỀU HƯỚNG, MODAL, GIỮ SÁNG MÀN HÌNH & CÀI ĐẶT ỨNG DỤNG (PWA)
   ========================================================================== */
window.App = (function () {
  let currentPage = "pos";
  let wakeLockSentinel = null;
  let wakeLockSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  let deferredInstallPrompt = null;

  function isStandaloneMode() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  }

  function updateInstallButtonsUI() {
    const btns = [
      document.getElementById("install-app-btn"),
      document.getElementById("staff-install-btn")
    ].filter(Boolean);

    const installed = isStandaloneMode();
    const canShow = !installed && (Boolean(deferredInstallPrompt) || isIosDevice());

    btns.forEach((btn) => {
      btn.classList.toggle("hidden", !canShow);
    });
  }

  async function triggerInstallApp() {
    if (isStandaloneMode()) {
      Utils.toast("Đã cài đặt dạng ứng dụng", "success");
      return;
    }

    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          Utils.toast("Đang cài ứng dụng lên màn hình chính...", "success");
        }
      } catch (_) {}
      deferredInstallPrompt = null;
      updateInstallButtonsUI();
      return;
    }

    if (isIosDevice()) {
      openModal({
        title: "📲 Cài ứng dụng trên iPhone / iPad",
        body: `
          <div style="display:flex;flex-direction:column;gap:10px;font-size:14px;">
            <div><strong>Bước 1:</strong> Mở bằng trình duyệt <strong>Safari</strong>, bấm nút <strong>Chia sẻ (⎋)</strong> ở thanh dưới.</div>
            <div><strong>Bước 2:</strong> Kéo xuống chọn <strong>"Thêm vào MH chính"</strong> → bấm <strong>Thêm</strong>.</div>
          </div>
        `,
        footer: `<button class="btn btn-primary" onclick="App.closeModal()">Đã hiểu</button>`
      });
      return;
    }

    openModal({
      title: "📲 Cài đặt thành ứng dụng",
      body: `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:14px;">
          <div>Bấm menu trình duyệt (<strong>⋮</strong>) ở góc trên → chọn <strong>"Cài đặt ứng dụng"</strong> hoặc <strong>"Thêm vào màn hình chính"</strong>.</div>
        </div>
      `,
      footer: `<button class="btn btn-primary" onclick="App.closeModal()">Đóng</button>`
    });
  }

  function setupPWA() {
    if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updateInstallButtonsUI();
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      updateInstallButtonsUI();
      Utils.toast("Đã cài đặt ứng dụng thành công!", "success");
    });

    updateInstallButtonsUI();
  }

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
        btn.textContent = "☀️";
        return;
      }

      if (enabled && wakeLockSentinel && !wakeLockSentinel.released) {
        btn.className = "wake-btn active";
        btn.textContent = "☀️ Sáng";
      } else if (enabled) {
        btn.className = "wake-btn pending";
        btn.textContent = "☀️ Sáng";
      } else {
        btn.className = "wake-btn";
        btn.textContent = "🌙 Tắt";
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
    if (!wakeLockSupported || document.visibilityState !== "visible") {
      updateWakeButtonUI();
      return false;
    }
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      updateWakeButtonUI();
      return true;
    }

    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
        updateWakeButtonUI();
      });
      updateWakeButtonUI();
      return true;
    } catch (err) {
      updateWakeButtonUI();
      if (!silent) Utils.toast("Chạm màn hình để bật giữ sáng", "default");
      return false;
    }
  }

  async function releaseWakeLock() {
    if (wakeLockSentinel) {
      try { await wakeLockSentinel.release(); } catch (_) {}
      wakeLockSentinel = null;
    }
    updateWakeButtonUI();
  }

  async function toggleWakeLock() {
    if (!wakeLockSupported) {
      Utils.toast("Trình duyệt chưa hỗ trợ giữ sáng", "warning");
      return;
    }
    const s = Store.getSettings();
    const nextState = !(s.keepScreenAwake !== false);
    s.keepScreenAwake = nextState;
    Store.saveSettings(s);

    if (nextState) {
      const ok = await requestWakeLock(false);
      if (ok) Utils.toast("☀️ Đã bật luôn sáng màn hình", "success");
    } else {
      await releaseWakeLock();
      Utils.toast("🌙 Đã tắt giữ sáng màn hình", "default");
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
    document.title = s.storeName || "Bán Hàng F&B";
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
      if (el) el.textContent = Utils.formatDateTime(new Date().toISOString());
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
    if (wakeBtn) wakeBtn.addEventListener("click", toggleWakeLock);

    const installBtn = document.getElementById("install-app-btn");
    if (installBtn) installBtn.addEventListener("click", triggerInstallApp);
  }

  function init() {
    applySettingsUI();
    updateLowStockBadge();
    startClock();
    bindGlobalEvents();
    setupWakeLockLifecycle();
    setupPWA();

    const params = new URLSearchParams(window.location.search);
    const joinCode = (params.get("join") || "").trim().toUpperCase();
    if (joinCode && window.P2P) {
      window.P2P.enterStaffMode(joinCode);
      return;
    }

    navigate("pos");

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
    updateInstallButtonsUI,
    triggerInstallApp,
    requestWakeLock,
    releaseWakeLock,
    toggleWakeLock
  };
})();
