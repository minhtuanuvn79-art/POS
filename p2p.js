/* ==========================================================================
   P2P.JS - KẾT NỐI TRỰC TIẾP MÁY-VỚI-MÁY (0Đ, KHÔNG CẦN THUÊ CSDL)
   - Máy chính (Host): Giữ toàn bộ dữ liệu, thu tiền, trừ kho, quản lí tất cả.
   - Máy phụ (Staff): Quét QR vào CHỈ xem sơ đồ bàn, xem món trong bàn & gửi order món.
   ========================================================================== */
window.AppPages = window.AppPages || {};

window.P2P = (function () {
  const PEER_PREFIX = "fnbpos-p2p-";

  // =========================================================================
  // TRẠNG THÁI MÁY CHÍNH (HOST)
  // =========================================================================
  const hostState = {
    peer: null,
    status: "off", // off | starting | online | error
    errorMsg: "",
    roomCode: "",
    retryCount: 0,
    connections: new Map(), // peerId -> { conn, staffName, connectedAt, orderCount }
    recentLogs: [] // { time, staffName, tableName, summary }
  };

  // =========================================================================
  // TRẠNG THÁI MÁY PHỤ (STAFF CLIENT - CHỈ ORDER & XEM BÀN)
  // =========================================================================
  const staffState = {
    active: false,
    peer: null,
    conn: null,
    status: "idle", // idle | connecting | connected | disconnected | error
    errorMsg: "",
    roomCode: "",
    staffName: localStorage.getItem("fnb_staff_name_v1") || "Phục vụ",
    heartbeatTimer: null,
    // Dữ liệu đồng bộ chỉ-đọc từ Máy chính (không chứa giá vốn, doanh thu, hóa đơn, kho)
    remote: {
      storeName: "Đang kết nối...",
      categories: [],
      tableAreas: [],
      tables: [],
      menu: [],
      tableOrders: {}
    },
    // Giao diện máy phụ
    tab: "tables", // "tables" | "order"
    tableAreaFilter: "Tất cả",
    tableStatusFilter: "Tất cả",
    selectedTableId: null,
    search: "",
    category: "Tất cả",
    swipeAnim: "",
    draftItems: [], // [{ menuId, name, price, qty, note }] - Chỉ chứa món mới chuẩn bị gửi
    sending: false
  };

  let staffSwipeStartX = 0;
  let staffSwipeStartY = 0;
  let staffSwipeTracking = false;

  // =========================================================================
  // HÀM TIỆN ÍCH CHUNG
  // =========================================================================
  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Tránh 0/O, 1/I dễ nhầm
    let out = "";
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function ensureRoomCode() {
    const s = Store.getSettings();
    if (s.p2pRoomCode && /^[A-Z0-9]{4,10}$/i.test(s.p2pRoomCode)) {
      return s.p2pRoomCode.toUpperCase();
    }
    const code = generateRoomCode();
    s.p2pRoomCode = code;
    Store.saveSettings(s);
    return code;
  }

  function buildJoinUrl(code) {
    if (window.location.protocol === "file:") return "";
    return `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(code)}`;
  }

  function buildQrImageUrl(text) {
    return `https://api.qrserver.com/v1/create-qr-code/?size=250x250&margin=8&data=${encodeURIComponent(text)}`;
  }

  // Phát tiếng chuông nhẹ trên Máy chính khi Máy phụ gửi đơn mới
  function playOrderChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const playTone = (freq, startOffset, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffset);
        osc.stop(ctx.currentTime + startOffset + duration + 0.02);
      };
      playTone(880, 0, 0.16);
      playTone(1174, 0.16, 0.24);
    } catch (_) {}
  }

  // Tạo gói dữ liệu gọn & bảo mật để gửi cho Máy phụ (CHỈ thực đơn bán + sơ đồ bàn + món trong bàn)
  function buildPublicStatePayload() {
    const s = Store.getSettings();
    const inventory = Store.getInventory();
    const rawMenu = Store.getMenu();
    const rawOrders = Store.getTableOrders();

    // Chỉ gửi thông tin cần thiết để order (không lộ giá vốn, kho chi tiết, doanh thu, tài khoản)
    const safeMenu = rawMenu.map((m) => {
      const rec = Utils.evaluateRecipe(m.recipe, inventory);
      return {
        id: m.id,
        code: m.code || "",
        name: m.name,
        category: m.category || "Khác",
        price: Number(m.price) || 0,
        available: m.available !== false,
        image: m.image || "",
        desc: m.desc || "",
        maxServings: rec.hasRecipe ? rec.maxServings : null
      };
    });

    const safeOrders = {};
    Object.keys(rawOrders).forEach((tbId) => {
      const ord = rawOrders[tbId];
      if (!ord || !Array.isArray(ord.items) || !ord.items.length) return;
      safeOrders[tbId] = {
        tableId: tbId,
        openedAt: ord.openedAt,
        discount: Number(ord.discount) || 0,
        items: ord.items.map((it) => ({
          name: it.name,
          qty: Number(it.qty) || 1,
          price: Number(it.price) || 0,
          note: it.note || "",
          served: Boolean(it.served)
        }))
      };
    });

    return {
      type: "SYNC_STATE",
      payload: {
        storeName: s.storeName || "Quán Ăn & Nước Uống",
        categories: s.categories || [],
        tableAreas: s.tableAreas || [],
        tables: Store.getTables(),
        menu: safeMenu,
        tableOrders: safeOrders
      }
    };
  }

  function updateHostBadges() {
    const count = hostState.connections.size;
    const isOnline = hostState.status === "online";

    const navBadge = document.getElementById("p2p-nav-badge");
    if (navBadge) {
      navBadge.textContent = count;
      navBadge.classList.toggle("hidden", !isOnline);
    }

    const topBtn = document.getElementById("p2p-topbar-btn");
    if (topBtn) {
      if (isOnline) {
        topBtn.classList.remove("hidden");
        topBtn.classList.add("online");
        topBtn.textContent = `📡 ${count} máy phụ`;
      } else if (hostState.status === "starting") {
        topBtn.classList.remove("hidden");
        topBtn.classList.remove("online");
        topBtn.textContent = "📡 Đang phát...";
      } else {
        topBtn.classList.add("hidden");
      }
    }
  }

  function refreshConnectPageIfOpen() {
    if (window.App && window.App.getCurrentPage && window.App.getCurrentPage() === "connect") {
      window.AppPages.connect.render();
    }
  }

  // =========================================================================
  // LOGIC MÁY CHÍNH (HOST)
  // =========================================================================
  function broadcastState() {
    if (hostState.status !== "online" || hostState.connections.size === 0) return;
    const msg = buildPublicStatePayload();
    hostState.connections.forEach((info, peerId) => {
      try {
        if (info.conn && info.conn.open) {
          info.conn.send(msg);
        }
      } catch (err) {
        console.warn("Lỗi gửi đồng bộ tới máy phụ:", peerId, err);
      }
    });
  }

  function handleStaffOrderOnHost(conn, peerId, data) {
    const tables = Store.getTables();
    const table = tables.find((t) => t.id === data.tableId);
    if (!table) {
      try { conn.send({ type: "ORDER_ACK", ok: false, message: "Bàn không tồn tại trên Máy chính" }); } catch (_) {}
      return;
    }

    const menuMap = new Map(Store.getMenu().map((m) => [m.id, m]));
    const incomingItems = Array.isArray(data.items) ? data.items : [];
    const validatedItems = [];

    incomingItems.forEach((reqIt) => {
      const menuObj = menuMap.get(reqIt.menuId);
      const qty = Math.max(1, Math.round(Number(reqIt.qty) || 0));
      if (!menuObj || menuObj.available === false || qty <= 0) return;
      validatedItems.push({
        menuId: menuObj.id,
        code: menuObj.code || "",
        name: menuObj.name,
        price: Number(menuObj.price) || 0,
        cost: Number(menuObj.cost) || 0,
        qty,
        note: String(reqIt.note || "").trim(),
        served: false
      });
    });

    if (!validatedItems.length) {
      try { conn.send({ type: "ORDER_ACK", ok: false, message: "Không có món hợp lệ (hoặc món đã tạm hết)" }); } catch (_) {}
      return;
    }

    const existing = Store.getTableOrder(table.id);
    const mergedItems = existing && Array.isArray(existing.items)
      ? JSON.parse(JSON.stringify(existing.items))
      : [];

    validatedItems.forEach((newIt) => {
      const same = mergedItems.find((x) => x.menuId === newIt.menuId && (x.note || "") === newIt.note && !x.served);
      if (same) same.qty += newIt.qty;
      else mergedItems.push(newIt);
    });

    Store.setTableOrder(table.id, {
      tableId: table.id,
      openedAt: (existing && existing.openedAt) ? existing.openedAt : new Date().toISOString(),
      items: mergedItems,
      discount: existing ? (Number(existing.discount) || 0) : 0,
      paymentMethod: existing ? (existing.paymentMethod || "Tiền mặt") : "Tiền mặt",
      customerNote: existing ? (existing.customerNote || "") : ""
    });

    // Cập nhật thống kê kết nối & lịch sử nhận đơn
    const staffName = String(data.staffName || "Máy phụ").trim();
    const clientInfo = hostState.connections.get(peerId);
    if (clientInfo) {
      clientInfo.staffName = staffName;
      clientInfo.orderCount = (clientInfo.orderCount || 0) + 1;
    }

    const summary = validatedItems.map((x) => `${x.name} x${x.qty}`).join(", ");
    hostState.recentLogs.unshift({
      time: new Date().toISOString(),
      staffName,
      tableName: table.name,
      summary
    });
    if (hostState.recentLogs.length > 30) hostState.recentLogs.length = 30;

    // Phản hồi xác nhận về đúng máy phụ vừa gửi
    try {
      conn.send({
        type: "ORDER_ACK",
        ok: true,
        tableId: table.id,
        tableName: table.name,
        itemCount: validatedItems.reduce((s, i) => s + i.qty, 0)
      });
    } catch (_) {}

    // Đồng bộ lại ngay cho POS trên Máy chính + chuông báo
    if (window.AppPages && window.AppPages.pos && window.AppPages.pos.reloadActiveTableFromStore) {
      window.AppPages.pos.reloadActiveTableFromStore(table.id);
    }
    playOrderChime();
    Utils.toast(`🔔 ${table.name} có đơn mới (${staffName}): ${summary}`, "success");
    refreshConnectPageIfOpen();
  }

  function startHost(silent = false) {
    if (typeof Peer === "undefined") {
      hostState.status = "error";
      hostState.errorMsg = "Không tải được thư viện PeerJS (kiểm tra kết nối mạng).";
      if (!silent) Utils.toast(hostState.errorMsg, "error");
      updateHostBadges();
      refreshConnectPageIfOpen();
      return;
    }

    if (hostState.peer && !hostState.peer.destroyed && hostState.status === "online") {
      return;
    }

    if (hostState.peer) {
      try { hostState.peer.destroy(); } catch (_) {}
      hostState.peer = null;
    }

    const code = ensureRoomCode();
    hostState.roomCode = code;
    hostState.status = "starting";
    hostState.errorMsg = "";
    updateHostBadges();
    refreshConnectPageIfOpen();

    const s = Store.getSettings();
    if (!s.autoHostP2P) {
      s.autoHostP2P = true;
      Store.saveSettings(s);
    }

    const peerId = PEER_PREFIX + code.toLowerCase();
    const peer = new Peer(peerId, { debug: 0 });
    hostState.peer = peer;

    peer.on("open", () => {
      hostState.status = "online";
      hostState.retryCount = 0;
      hostState.errorMsg = "";
      updateHostBadges();
      refreshConnectPageIfOpen();
      if (!silent) Utils.toast(`📡 Đã bật Máy chính (Mã: ${code})`, "success");
    });

    peer.on("connection", (conn) => {
      conn.on("open", () => {
        hostState.connections.set(conn.peer, {
          conn,
          staffName: "Máy phụ",
          connectedAt: new Date().toISOString(),
          orderCount: 0
        });
        // Gửi ngay toàn bộ thực đơn & sơ đồ bàn cho máy phụ
        try { conn.send(buildPublicStatePayload()); } catch (_) {}
        updateHostBadges();
        refreshConnectPageIfOpen();
      });

      conn.on("data", (data) => {
        if (!data || typeof data !== "object") return;
        if (data.type === "HELLO") {
          const info = hostState.connections.get(conn.peer);
          if (info) info.staffName = String(data.staffName || "Phục vụ").trim() || "Phục vụ";
          try { conn.send(buildPublicStatePayload()); } catch (_) {}
          Utils.toast(`📱 ${info ? info.staffName : "Máy phụ"} vừa kết nối`, "default");
          updateHostBadges();
          refreshConnectPageIfOpen();
        } else if (data.type === "PING") {
          try { conn.send({ type: "PONG" }); } catch (_) {}
        } else if (data.type === "REQUEST_SYNC") {
          try { conn.send(buildPublicStatePayload()); } catch (_) {}
        } else if (data.type === "SUBMIT_ORDER") {
          handleStaffOrderOnHost(conn, conn.peer, data);
        }
      });

      const onDrop = () => {
        if (hostState.connections.has(conn.peer)) {
          hostState.connections.delete(conn.peer);
          updateHostBadges();
          refreshConnectPageIfOpen();
        }
      };
      conn.on("close", onDrop);
      conn.on("error", onDrop);
    });

    peer.on("disconnected", () => {
      if (hostState.status === "online" && !peer.destroyed) {
        try { peer.reconnect(); } catch (_) {}
      }
    });

    peer.on("error", (err) => {
      console.error("PeerJS Host error:", err);
      if (err && err.type === "unavailable-id" && hostState.retryCount < 3) {
        // Thường xảy ra ngay sau khi F5 trình duyệt, chờ 2.5s rồi tự kết nối lại cùng mã
        hostState.retryCount += 1;
        setTimeout(() => {
          if (hostState.status !== "off") startHost(true);
        }, 2500);
        return;
      }
      hostState.status = "error";
      hostState.errorMsg = err && err.type === "unavailable-id"
        ? "Mã kết nối này đang được mở ở một tab/máy khác. Hãy đóng tab kia hoặc bấm Đổi mã mới."
        : "Không thể kết nối máy chủ trung gian P2P (kiểm tra kết nối mạng).";
      if (!silent) Utils.toast(hostState.errorMsg, "error");
      updateHostBadges();
      refreshConnectPageIfOpen();
    });
  }

  function stopHost() {
    hostState.connections.forEach((info) => {
      try { info.conn.close(); } catch (_) {}
    });
    hostState.connections.clear();
    if (hostState.peer) {
      try { hostState.peer.destroy(); } catch (_) {}
      hostState.peer = null;
    }
    hostState.status = "off";
    hostState.errorMsg = "";

    const s = Store.getSettings();
    s.autoHostP2P = false;
    Store.saveSettings(s);

    updateHostBadges();
    Utils.toast("Đã tắt phát kết nối máy phụ", "default");
    refreshConnectPageIfOpen();
  }

  function kickClient(peerId) {
    const info = hostState.connections.get(peerId);
    if (!info) return;
    try { info.conn.send({ type: "KICKED" }); } catch (_) {}
    setTimeout(() => {
      try { info.conn.close(); } catch (_) {}
      hostState.connections.delete(peerId);
      updateHostBadges();
      refreshConnectPageIfOpen();
    }, 120);
    Utils.toast(`Đã ngắt kết nối ${info.staffName}`, "warning");
  }

  function regenerateCode() {
    if (!confirm("Đổi mã kết nối mới? Các máy phụ đang kết nối bằng mã cũ sẽ bị ngắt và cần quét lại mã QR mới.")) return;
    const wasOnline = hostState.status === "online" || hostState.status === "starting";
    if (wasOnline) stopHost();
    const s = Store.getSettings();
    s.p2pRoomCode = generateRoomCode();
    Store.saveSettings(s);
    hostState.roomCode = s.p2pRoomCode;
    Utils.toast(`Đã đổi sang mã mới: ${s.p2pRoomCode}`, "success");
    if (wasOnline) startHost(false);
    else refreshConnectPageIfOpen();
  }

  function copyJoinLink() {
    const code = ensureRoomCode();
    const url = buildJoinUrl(code) || code;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => Utils.toast("Đã sao chép đường link kết nối!", "success"))
        .catch(() => prompt("Copy đường link này gửi cho máy phụ:", url));
    } else {
      prompt("Copy đường link này gửi cho máy phụ:", url);
    }
  }

  // =========================================================================
  // LOGIC MÁY PHỤ (STAFF ORDER MODE - CHỈ XEM BÀN, XEM MÓN TRONG BÀN & ORDER)
  // =========================================================================
  function enterStaffMode(initialCode = "") {
    // Tắt host nếu đang bật
    if (hostState.peer) {
      try { hostState.peer.destroy(); } catch (_) {}
      hostState.peer = null;
      hostState.status = "off";
    }

    staffState.active = true;
    staffState.roomCode = String(initialCode || "").trim().toUpperCase();
    staffState.tab = "tables";
    staffState.selectedTableId = null;
    staffState.draftItems = [];

    document.getElementById("app-shell").classList.add("hidden");
    const shell = document.getElementById("staff-shell");
    shell.classList.remove("hidden");

    renderStaffShell();

    if (staffState.roomCode) {
      connectStaffToHost(staffState.roomCode);
    }
  }

  function exitStaffMode() {
    if (staffState.draftItems.length) {
      if (!confirm("Bạn đang có món chưa gửi về Máy chính. Vẫn thoát chế độ Máy phụ?")) return;
    }
    disconnectStaffClient();
    staffState.active = false;
    document.getElementById("staff-shell").classList.add("hidden");
    document.getElementById("app-shell").classList.remove("hidden");

    // Xóa tham số ?join= trên thanh địa chỉ nếu có
    if (window.location.search.includes("join=")) {
      const cleanUrl = window.location.origin + window.location.pathname;
      try { window.history.replaceState({}, "", cleanUrl); } catch (_) {}
    }
    App.navigate("pos");
  }

  function disconnectStaffClient() {
    if (staffState.heartbeatTimer) {
      clearInterval(staffState.heartbeatTimer);
      staffState.heartbeatTimer = null;
    }
    if (staffState.conn) {
      try { staffState.conn.close(); } catch (_) {}
      staffState.conn = null;
    }
    if (staffState.peer) {
      try { staffState.peer.destroy(); } catch (_) {}
      staffState.peer = null;
    }
    staffState.status = "disconnected";
  }

  function connectStaffToHost(codeInput) {
    const code = String(codeInput || staffState.roomCode || "").trim().toUpperCase();
    if (!code) {
      Utils.toast("Vui lòng nhập mã kết nối 6 ký tự của Máy chính", "warning");
      return;
    }
    if (typeof Peer === "undefined") {
      staffState.status = "error";
      staffState.errorMsg = "Không tải được thư viện PeerJS (kiểm tra kết nối mạng).";
      renderStaffShell();
      return;
    }

    disconnectStaffClient();
    staffState.roomCode = code;
    staffState.status = "connecting";
    staffState.errorMsg = "";
    renderStaffShell();

    const peer = new Peer({ debug: 0 });
    staffState.peer = peer;

    peer.on("open", () => {
      const conn = peer.connect(PEER_PREFIX + code.toLowerCase(), { reliable: true });
      staffState.conn = conn;

      const connectTimeout = setTimeout(() => {
        if (staffState.status === "connecting") {
          staffState.status = "error";
          staffState.errorMsg = `Không tìm thấy Máy chính với mã "${code}". Hãy kiểm tra Máy chính đã bật "Phát kết nối" chưa.`;
          renderStaffShell();
        }
      }, 10000);

      conn.on("open", () => {
        clearTimeout(connectTimeout);
        staffState.status = "connected";
        staffState.errorMsg = "";
        conn.send({ type: "HELLO", staffName: staffState.staffName });

        // Heartbeat mỗi 20 giây giữ kết nối ổn định
        staffState.heartbeatTimer = setInterval(() => {
          if (staffState.conn && staffState.conn.open) {
            try { staffState.conn.send({ type: "PING" }); } catch (_) {}
          }
        }, 20000);

        renderStaffShell();
      });

      conn.on("data", (data) => {
        if (!data || typeof data !== "object") return;
        if (data.type === "SYNC_STATE" && data.payload) {
          staffState.remote = data.payload;
          document.title = `${data.payload.storeName || "Order"} - Máy phụ`;
          renderStaffShell();
        } else if (data.type === "ORDER_ACK") {
          staffState.sending = false;
          if (data.ok) {
            staffState.draftItems = [];
            Utils.toast(`✅ Đã gửi ${data.itemCount} món cho ${data.tableName} về Máy chính!`, "success");
            staffState.tab = "tables";
          } else {
            Utils.toast(data.message || "Máy chính từ chối đơn", "error");
          }
          renderStaffShell();
        } else if (data.type === "KICKED") {
          disconnectStaffClient();
          staffState.status = "error";
          staffState.errorMsg = "Máy chính đã ngắt kết nối thiết bị này.";
          renderStaffShell();
        }
      });

      conn.on("close", () => {
        clearTimeout(connectTimeout);
        if (staffState.heartbeatTimer) {
          clearInterval(staffState.heartbeatTimer);
          staffState.heartbeatTimer = null;
        }
        if (staffState.status !== "error") {
          staffState.status = "disconnected";
          staffState.errorMsg = "Mất kết nối tới Máy chính.";
        }
        staffState.sending = false;
        renderStaffShell();
      });

      conn.on("error", () => {
        clearTimeout(connectTimeout);
        staffState.status = "error";
        staffState.errorMsg = "Lỗi đường truyền tới Máy chính. Bấm Thử kết nối lại.";
        staffState.sending = false;
        renderStaffShell();
      });
    });

    peer.on("error", (err) => {
      staffState.status = "error";
      staffState.errorMsg = err && err.type === "peer-unavailable"
        ? `Không tìm thấy Máy chính mã "${code}". Kiểm tra lại Máy chính đang bật phát kết nối chưa.`
        : "Lỗi kết nối mạng P2P. Hãy kiểm tra Wi-Fi/4G rồi thử lại.";
      renderStaffShell();
    });
  }

  function editStaffName() {
    const next = prompt("Nhập tên nhân viên hiển thị trên Máy chính:", staffState.staffName);
    if (next === null) return;
    const trimmed = next.trim() || "Phục vụ";
    staffState.staffName = trimmed;
    localStorage.setItem("fnb_staff_name_v1", trimmed);
    if (staffState.conn && staffState.conn.open) {
      try { staffState.conn.send({ type: "HELLO", staffName: trimmed }); } catch (_) {}
    }
    renderStaffShell();
  }

  function getStaffCategories() {
    const r = staffState.remote;
    return ["Tất cả", ...new Set([...(r.categories || []), ...(r.menu || []).map((m) => m.category).filter(Boolean)])];
  }

  function staffStepCategory(dir) {
    const cats = getStaffCategories();
    if (cats.length <= 1) return;
    const cur = Math.max(0, cats.indexOf(staffState.category));
    staffState.category = cats[(cur + dir + cats.length) % cats.length];
    staffState.swipeAnim = dir > 0 ? "left" : "right";
    renderStaffShell();
    setTimeout(() => { staffState.swipeAnim = ""; }, 260);
  }

  function bindStaffSwipeEvents() {
    const zone = document.getElementById("staff-swipe-zone");
    if (!zone) return;
    zone.addEventListener("touchstart", (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (["input", "select", "textarea"].includes(tag)) return;
      staffSwipeStartX = e.touches[0].clientX;
      staffSwipeStartY = e.touches[0].clientY;
      staffSwipeTracking = true;
    }, { passive: true });

    zone.addEventListener("touchend", (e) => {
      if (!staffSwipeTracking || !e.changedTouches || !e.changedTouches.length) return;
      staffSwipeTracking = false;
      const dx = e.changedTouches[0].clientX - staffSwipeStartX;
      const dy = e.changedTouches[0].clientY - staffSwipeStartY;
      if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        staffStepCategory(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  function staffSelectTable(tableId) {
    staffState.selectedTableId = tableId;
    staffState.tab = "order";
    renderStaffShell();
  }

  function staffAddDraftItem(menuId) {
    if (!staffState.selectedTableId) {
      Utils.toast("Hãy chọn bàn trước khi bấm gọi món!", "warning");
      return;
    }
    const item = (staffState.remote.menu || []).find((m) => m.id === menuId);
    if (!item) return;
    if (item.available === false) {
      Utils.toast("Món này đang tạm hết", "warning");
      return;
    }
    const existing = staffState.draftItems.find((d) => d.menuId === menuId && !d.note);
    if (existing) {
      existing.qty += 1;
    } else {
      staffState.draftItems.push({
        menuId: item.id,
        name: item.name,
        price: Number(item.price) || 0,
        qty: 1,
        note: ""
      });
    }
    renderStaffShell();
  }

  function staffUpdateDraftQty(idx, delta) {
    if (!staffState.draftItems[idx]) return;
    staffState.draftItems[idx].qty += delta;
    if (staffState.draftItems[idx].qty <= 0) staffState.draftItems.splice(idx, 1);
    renderStaffShell();
  }

  function staffSetDraftNote(idx, val) {
    if (staffState.draftItems[idx]) staffState.draftItems[idx].note = val;
  }

  function staffClearDraft() {
    staffState.draftItems = [];
    renderStaffShell();
  }

  function staffSubmitOrder() {
    if (staffState.status !== "connected" || !staffState.conn || !staffState.conn.open) {
      Utils.toast("Chưa kết nối được Máy chính. Hãy bấm Kết nối lại!", "error");
      return;
    }
    if (!staffState.selectedTableId) {
      Utils.toast("Vui lòng chọn bàn trước khi gửi đơn", "warning");
      return;
    }
    if (!staffState.draftItems.length) {
      Utils.toast("Chưa chọn món nào để gửi", "warning");
      return;
    }

    staffState.sending = true;
    renderStaffShell();

    try {
      staffState.conn.send({
        type: "SUBMIT_ORDER",
        tableId: staffState.selectedTableId,
        staffName: staffState.staffName,
        items: staffState.draftItems.map((d) => ({
          menuId: d.menuId,
          qty: d.qty,
          note: d.note || ""
        }))
      });
    } catch (err) {
      staffState.sending = false;
      Utils.toast("Gửi đơn thất bại, thử lại!", "error");
      renderStaffShell();
    }
  }

  function refreshStaffTimers() {
    document.querySelectorAll("#staff-shell [data-opened-at]").forEach((el) => {
      const iso = el.getAttribute("data-opened-at");
      if (iso) el.textContent = Utils.formatElapsedTime(iso);
    });
  }

  // =========================================================================
  // RENDER GIAO DIỆN MÁY PHỤ (STAFF SHELL)
  // =========================================================================
  function renderStaffTablesView() {
    const tables = staffState.remote.tables || [];
    const orders = staffState.remote.tableOrders || {};
    const areas = ["Tất cả", ...new Set([...(staffState.remote.tableAreas || []), ...tables.map((t) => t.area).filter(Boolean)])];

    if (!tables.length) {
      return `
        <div class="empty-state">
          <div class="empty-icon">🪑</div>
          <div class="empty-title">Máy chính chưa tạo sơ đồ bàn</div>
          <div class="empty-desc">Hãy bảo chủ quán / thu ngân tạo bàn trong mục "Thiết lập sơ đồ bàn" trên Máy chính, danh sách bàn sẽ tự hiện lên đây ngay lập tức.</div>
        </div>
      `;
    }

    const filtered = tables.filter((t) => {
      if (staffState.tableAreaFilter !== "Tất cả" && t.area !== staffState.tableAreaFilter) return false;
      const ord = orders[t.id];
      const busy = ord && Array.isArray(ord.items) && ord.items.length > 0;
      if (staffState.tableStatusFilter === "Đang có khách" && !busy) return false;
      if (staffState.tableStatusFilter === "Bàn trống" && busy) return false;
      return true;
    });

    const busyCount = tables.filter((t) => orders[t.id] && orders[t.id].items && orders[t.id].items.length).length;

    return `
      <div class="card" style="margin-bottom:12px;">
        <div class="toolbar" style="margin-bottom:0;">
          <div class="toolbar-group">
            <select class="select filter-select" onchange="P2P.setStaffFilter('tableAreaFilter', this.value)">
              ${areas.map((a) => `<option value="${Utils.escapeHtml(a)}" ${staffState.tableAreaFilter === a ? "selected" : ""}>Khu vực: ${Utils.escapeHtml(a)}</option>`).join("")}
            </select>
            <select class="select filter-select" onchange="P2P.setStaffFilter('tableStatusFilter', this.value)">
              ${["Tất cả", "Đang có khách", "Bàn trống"].map((st) => `<option value="${st}" ${staffState.tableStatusFilter === st ? "selected" : ""}>Trạng thái: ${st}</option>`).join("")}
            </select>
          </div>
          <span class="badge badge-warning">Đang ngồi: ${busyCount}/${tables.length} bàn</span>
        </div>
      </div>

      <div class="pos-table-grid">
        ${filtered.map((t) => {
          const ord = orders[t.id];
          const isBusy = ord && Array.isArray(ord.items) && ord.items.length > 0;

          if (!isBusy) {
            return `
              <div class="pos-table-card empty" onclick="P2P.staffSelectTable('${t.id}')">
                <div class="pos-table-head">
                  <div>
                    <div class="pos-table-name">${Utils.escapeHtml(t.name)}</div>
                    <div class="text-muted" style="font-size:12px;">${Utils.escapeHtml(t.area || "Trong nhà")} • ${t.seats || 4} chỗ</div>
                  </div>
                  <span class="badge badge-success">Trống</span>
                </div>
                <div class="pos-table-empty-body">Bấm để gọi món cho bàn này</div>
              </div>
            `;
          }

          const totalMoney = Math.max(0, ord.items.reduce((s, it) => s + it.price * it.qty, 0) - (Number(ord.discount) || 0));
          const servedCount = ord.items.filter((it) => it.served).length;

          return `
            <div class="pos-table-card busy ${staffState.selectedTableId === t.id ? "selected" : ""}">
              <div class="pos-table-head">
                <div>
                  <div class="pos-table-name">${Utils.escapeHtml(t.name)}</div>
                  <div class="pos-table-time">
                    🕒 Vào ${Utils.formatTimeOnly(ord.openedAt)} • <strong data-opened-at="${ord.openedAt}">${Utils.formatElapsedTime(ord.openedAt)}</strong>
                  </div>
                </div>
                <span class="badge ${servedCount === ord.items.length ? "badge-success" : "badge-warning"}">
                  ${servedCount === ord.items.length ? "✓ Đủ món" : `Lên ${servedCount}/${ord.items.length}`}
                </span>
              </div>

              <div class="pos-table-checklist">
                ${ord.items.map((it) => `
                  <div class="table-check-item ${it.served ? "done" : ""}" style="cursor:default;">
                    <span>${it.served ? "✅" : "⏳"}</span>
                    <span class="table-check-name">
                      ${Utils.escapeHtml(it.name)}
                      ${it.note ? `<small class="text-muted"> (${Utils.escapeHtml(it.note)})</small>` : ""}
                    </span>
                    <span class="table-check-qty">x${it.qty}</span>
                  </div>
                `).join("")}
              </div>

              <div class="pos-table-foot">
                <div class="pos-table-total">${Utils.formatMoney(totalMoney)}</div>
                <button class="btn btn-primary btn-sm" onclick="P2P.staffSelectTable('${t.id}')">+ Gọi thêm món</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderStaffOrderView() {
    const tables = staffState.remote.tables || [];
    const orders = staffState.remote.tableOrders || {};
    const menu = staffState.remote.menu || [];
    const selectedTable = tables.find((t) => t.id === staffState.selectedTableId) || null;
    const existingOrder = selectedTable ? orders[selectedTable.id] : null;
    const categories = getStaffCategories();
    const catIdx = Math.max(0, categories.indexOf(staffState.category));
    const animClass = staffState.swipeAnim === "left" ? "swipe-left-in" : staffState.swipeAnim === "right" ? "swipe-right-in" : "";

    const filteredMenu = menu.filter((item) => {
      const okCat = staffState.category === "Tất cả" || item.category === staffState.category;
      const okQ = Utils.matchesQuery(`${item.name || ""} ${item.code || ""} ${item.category || ""}`, staffState.search);
      return okCat && okQ;
    });

    const draftTotalQty = staffState.draftItems.reduce((s, d) => s + d.qty, 0);
    const draftTotalMoney = staffState.draftItems.reduce((s, d) => s + d.price * d.qty, 0);

    return `
      <div class="pos-layout">
        <div id="staff-swipe-zone" class="pos-swipe-zone">
          <div class="card" style="margin-bottom:12px;">
            <div class="toolbar" style="margin-bottom:8px;">
              <div class="toolbar-group">
                <select class="select filter-select" onchange="P2P.setStaffSelectedTable(this.value)" title="Chọn bàn cần gọi món">
                  <option value="">-- Chọn bàn gọi món --</option>
                  ${tables.map((t) => {
                    const busy = orders[t.id] && orders[t.id].items && orders[t.id].items.length > 0;
                    return `<option value="${t.id}" ${staffState.selectedTableId === t.id ? "selected" : ""}>${Utils.escapeHtml(t.name)} (${busy ? "Đang ngồi" : "Trống"})</option>`;
                  }).join("")}
                </select>
                <input id="staff-search-input" class="input" style="width:210px;" placeholder="🔍 Tìm món..." value="${Utils.escapeHtml(staffState.search)}" oninput="P2P.setStaffSearch(this.value)" />
                <select class="select filter-select" onchange="P2P.setStaffCategory(this.value)">
                  ${categories.map((c) => `<option value="${Utils.escapeHtml(c)}" ${staffState.category === c ? "selected" : ""}>Nhóm: ${Utils.escapeHtml(c)}</option>`).join("")}
                </select>
              </div>
            </div>

            ${categories.length > 1 ? `
              <div class="swipe-cat-bar">
                <button type="button" class="swipe-arrow-btn" onclick="P2P.staffStepCategory(-1)">‹</button>
                <div class="swipe-cat-center">
                  <div class="swipe-cat-current">${Utils.escapeHtml(staffState.category)} <span class="text-muted" style="font-weight:500;">(${catIdx + 1}/${categories.length})</span></div>
                  <div class="swipe-dots">
                    ${categories.map((_, i) => `<span class="swipe-dot ${i === catIdx ? "active" : ""}"></span>`).join("")}
                  </div>
                </div>
                <button type="button" class="swipe-arrow-btn" onclick="P2P.staffStepCategory(1)">›</button>
              </div>
            ` : ""}
          </div>

          ${!selectedTable ? `
            <div class="card" style="margin-bottom:12px;background:var(--warning-soft);border-color:#fde68a;color:#92400e;font-size:13px;">
              👆 Hãy chọn một bàn ở ô phía trên hoặc quay lại tab <strong>🪑 Sơ đồ bàn</strong> để bấm chọn bàn cần gọi món.
            </div>
          ` : ""}

          ${filteredMenu.length === 0
            ? `<div class="empty-state"><div class="empty-title">Không có món nào</div></div>`
            : `<div class="pos-menu-grid ${animClass}">
                ${filteredMenu.map((item) => {
                  let stockLine = "";
                  if (item.maxServings !== null && item.maxServings !== undefined) {
                    const cls = item.maxServings <= 0 ? "empty" : item.maxServings <= 5 ? "low" : "";
                    stockLine = `<div class="pos-stock-pill ${cls}">${item.maxServings <= 0 ? "⚠️ Kho thiếu NL" : `Còn ~${item.maxServings} phần`}</div>`;
                  }
                  return `
                    <div class="pos-item-card ${item.available === false ? "sold-out" : ""}" onclick="P2P.staffAddDraftItem('${item.id}')">
                      <div class="pos-item-thumb">
                        ${item.image ? `<img src="${Utils.escapeHtml(item.image)}" alt="${Utils.escapeHtml(item.name)}" />` : "🍜"}
                        ${item.available === false ? `<span class="badge badge-danger pos-item-badge">Hết món</span>` : ""}
                      </div>
                      <div class="pos-item-body">
                        <div class="pos-item-cat">${Utils.escapeHtml(item.category || "")}</div>
                        <div class="pos-item-name">${Utils.escapeHtml(item.name)}</div>
                        ${stockLine}
                        <div class="pos-item-price">${Utils.formatMoney(item.price)}</div>
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>`
          }
        </div>

        <aside class="pos-cart">
          <div class="active-table-banner">
            <div>
              <div class="font-bold" style="color:var(--primary);">
                ${selectedTable ? `🪑 Gọi món cho: ${Utils.escapeHtml(selectedTable.name)}` : "🪑 Chưa chọn bàn"}
              </div>
              <div style="font-size:11.5px;color:var(--text-muted);">
                ${existingOrder ? `Đã gọi trước: ${existingOrder.items.length} món • Vào ${Utils.formatTimeOnly(existingOrder.openedAt)}` : "Bàn hiện đang trống"}
              </div>
            </div>
            <button class="btn btn-outline btn-sm" onclick="P2P.setStaffTab('tables')">Đổi bàn</button>
          </div>

          ${existingOrder && existingOrder.items && existingOrder.items.length ? `
            <div style="padding:8px 14px;background:#f8fafc;border-bottom:1px solid var(--border);font-size:12px;">
              <div class="font-bold text-muted" style="margin-bottom:4px;">📋 Món bàn này đã gọi trên Máy chính:</div>
              <div style="max-height:105px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;">
                ${existingOrder.items.map((it) => `
                  <div style="display:flex;justify-content:space-between;gap:6px;">
                    <span style="${it.served ? "text-decoration:line-through;color:var(--text-muted);" : ""}">${it.served ? "✅" : "⏳"} ${Utils.escapeHtml(it.name)}</span>
                    <strong>x${it.qty}</strong>
                  </div>
                `).join("")}
              </div>
            </div>
          ` : ""}

          <div class="pos-cart-header">
            <div class="font-bold">Món mới chuẩn bị gửi (${draftTotalQty})</div>
            ${staffState.draftItems.length ? `<button class="btn btn-outline btn-sm" onclick="P2P.staffClearDraft()">Xóa nháp</button>` : ""}
          </div>

          <div class="pos-cart-items">
            ${staffState.draftItems.length === 0
              ? `<div class="text-center text-muted" style="padding:28px 10px;font-size:13px;">Bấm vào các món bên trái để thêm vào đơn gửi về Máy chính.</div>`
              : staffState.draftItems.map((d, idx) => `
                <div class="cart-row">
                  <div class="cart-row-top">
                    <div class="cart-row-name">${Utils.escapeHtml(d.name)}</div>
                    <div class="font-bold">${Utils.formatMoney(d.price * d.qty)}</div>
                  </div>
                  <div class="cart-row-controls">
                    <div class="text-muted" style="font-size:12px;">${Utils.formatMoney(d.price)}</div>
                    <div class="qty-stepper">
                      <button onclick="P2P.staffUpdateDraftQty(${idx}, -1)">−</button>
                      <span>${d.qty}</span>
                      <button onclick="P2P.staffUpdateDraftQty(${idx}, 1)">+</button>
                    </div>
                  </div>
                  <input class="cart-note-input" placeholder="Ghi chú món (ít đá, không hành...)" value="${Utils.escapeHtml(d.note)}" oninput="P2P.staffSetDraftNote(${idx}, this.value)" />
                </div>
              `).join("")
            }
          </div>

          <div class="pos-cart-footer">
            <div class="summary-total" style="margin-top:0;">
              <span>Tạm tính đợt gọi này</span>
              <span>${Utils.formatMoney(draftTotalMoney)}</span>
            </div>
            <button class="btn btn-primary btn-lg btn-block" onclick="P2P.staffSubmitOrder()" ${!selectedTable || !staffState.draftItems.length || staffState.sending ? "disabled" : ""}>
              ${staffState.sending ? "⏳ Đang gửi về Máy chính..." : `📤 Gửi đơn về Máy chính (${draftTotalQty} món)`}
            </button>
            <div class="text-muted text-center" style="font-size:11.5px;margin-top:6px;">
              Máy phụ chỉ gửi order món • Thanh toán & quản lí thực hiện trên Máy chính
            </div>
          </div>
        </aside>
      </div>
    `;
  }

  function renderStaffShell() {
    const shell = document.getElementById("staff-shell");
    if (!shell || !staffState.active) return;

    const statusBadge = staffState.status === "connected"
      ? `<span class="badge badge-success">🟢 Đã kết nối (${Utils.escapeHtml(staffState.roomCode)})</span>`
      : staffState.status === "connecting"
        ? `<span class="badge badge-info">🟡 Đang kết nối...</span>`
        : `<span class="badge badge-danger">🔴 Chưa kết nối</span>`;

    const isConnected = staffState.status === "connected";
    const allTables = staffState.remote.tables || [];
    const orders = staffState.remote.tableOrders || {};
    const busyCount = allTables.filter((t) => orders[t.id] && orders[t.id].items && orders[t.id].items.length).length;
    const draftQty = staffState.draftItems.reduce((s, i) => s + i.qty, 0);

    shell.innerHTML = `
      <header class="staff-topbar">
        <div class="topbar-left">
          <div class="brand-logo" style="width:36px;height:36px;font-size:18px;">📱</div>
          <div>
            <div class="font-bold" style="font-size:15.5px;">${Utils.escapeHtml(isConnected ? staffState.remote.storeName : "Chế độ Máy phụ (Order)")}</div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;">
              ${statusBadge}
              <button class="btn btn-outline btn-sm" style="padding:2px 8px;font-size:11.5px;" onclick="P2P.editStaffName()">👤 ${Utils.escapeHtml(staffState.staffName)}</button>
            </div>
          </div>
        </div>
        <div class="topbar-right">
          <button type="button" class="wake-btn" id="staff-wake-btn" onclick="App.toggleWakeLock()">☀️ Luôn sáng</button>
          ${!isConnected && staffState.roomCode ? `<button class="btn btn-soft btn-sm" onclick="P2P.connectStaffToHost()">🔄 Thử lại</button>` : ""}
          <button class="btn btn-outline btn-sm" onclick="P2P.exitStaffMode()">Thoát</button>
        </div>
      </header>

      <main class="main-content" style="max-width:1280px;margin:0 auto;width:100%;">
        ${!isConnected ? `
          <div class="card" style="max-width:460px;margin:24px auto;">
            <div class="card-header">
              <div class="card-title">📡 Kết nối vào Máy chính để Order</div>
            </div>
            ${staffState.errorMsg ? `
              <div style="padding:10px 12px;border-radius:8px;background:var(--danger-soft);color:var(--danger);font-size:13px;margin-bottom:12px;">
                ${Utils.escapeHtml(staffState.errorMsg)}
              </div>
            ` : ""}
            <div class="form-group" style="margin-bottom:12px;">
              <label class="form-label">Tên nhân viên</label>
              <input id="staff-join-name" class="input" value="${Utils.escapeHtml(staffState.staffName)}" placeholder="VD: Phục vụ 1, Nhân viên A..." oninput="P2P.setStaffNameSilent(this.value)" />
            </div>
            <div class="form-group" style="margin-bottom:14px;">
              <label class="form-label">Mã kết nối 6 ký tự (xem trên Máy chính)</label>
              <input id="staff-join-code" class="input" style="text-transform:uppercase;font-weight:700;letter-spacing:2px;font-size:16px;" value="${Utils.escapeHtml(staffState.roomCode)}" placeholder="VD: A7K9P2"
                oninput="P2P.setStaffRoomCodeSilent(this.value)"
                onkeydown="if(event.key==='Enter'){ event.preventDefault(); P2P.connectStaffToHost(); }" />
            </div>
            <button class="btn btn-primary btn-lg btn-block" onclick="P2P.connectStaffToHost()" ${staffState.status === "connecting" ? "disabled" : ""}>
              ${staffState.status === "connecting" ? "⏳ Đang kết nối Máy chính..." : "🔗 Kết nối ngay"}
            </button>
            <div class="form-hint" style="margin-top:10px;">
              Hoặc dùng camera điện thoại quét thẳng mã QR đang hiện trong mục <strong>📡 Kết nối máy phụ</strong> trên Máy chính.
            </div>
          </div>
        ` : `
          <div class="toolbar" style="margin-bottom:12px;">
            <div class="pos-subtabs" style="margin-bottom:0;">
              <button class="pos-subtab ${staffState.tab === "tables" ? "active" : ""}" onclick="P2P.setStaffTab('tables')">
                🪑 Sơ đồ bàn <span class="badge ${busyCount > 0 ? "badge-warning" : "badge-neutral"}" style="margin-left:4px;">${busyCount}/${allTables.length}</span>
              </button>
              <button class="pos-subtab ${staffState.tab === "order" ? "active" : ""}" onclick="P2P.setStaffTab('order')">
                🍜 Gọi món ${draftQty > 0 ? `<span class="badge badge-info" style="margin-left:4px;">${draftQty}</span>` : ""}
              </button>
            </div>
          </div>
          ${staffState.tab === "tables" ? renderStaffTablesView() : renderStaffOrderView()}
        `}
      </main>
    `;

    if (window.App && window.App.updateWakeButtonUI) {
      window.App.updateWakeButtonUI();
    }
    if (isConnected && staffState.tab === "order") {
      bindStaffSwipeEvents();
    }
  }

  // Tự nối lại nếu điện thoại máy phụ mới mở sáng lại sau khi tắt nền
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && staffState.active && staffState.roomCode && staffState.status !== "connected" && staffState.status !== "connecting") {
      connectStaffToHost(staffState.roomCode);
    }
  });

  // =========================================================================
  // TRANG QUẢN LÍ KẾT NỐI MÁY PHỤ TRÊN MÁY CHÍNH (AppPages.connect)
  // =========================================================================
  window.AppPages.connect = {
    title: "Kết nối máy phụ (P2P 0đ)",
    subtitle: "Cho điện thoại nhân viên quét QR để xem bàn & order món trực tiếp về Máy chính",
    render() {
      const code = ensureRoomCode();
      const joinUrl = buildJoinUrl(code);
      const isOnline = hostState.status === "online";
      const isStarting = hostState.status === "starting";
      const clients = Array.from(hostState.connections.entries());

      document.getElementById("main-content").innerHTML = `
        <div class="grid-2" style="margin-bottom:16px;">
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">📡 Máy chính (Thu ngân / Chủ quán)</div>
                <div class="form-hint">Kết nối trực tiếp máy-với-máy, 0đ trọn đời, không cần thuê server hay CSDL</div>
              </div>
              <span class="badge ${isOnline ? "badge-success" : isStarting ? "badge-info" : hostState.status === "error" ? "badge-danger" : "badge-neutral"}">
                ${isOnline ? "🟢 Đang phát kết nối" : isStarting ? "🟡 Đang khởi tạo..." : hostState.status === "error" ? "🔴 Lỗi kết nối" : "⚪ Đang tắt"}
              </span>
            </div>

            ${hostState.errorMsg ? `
              <div style="padding:10px 12px;border-radius:8px;background:var(--danger-soft);color:var(--danger);font-size:13px;margin-bottom:12px;">
                ${Utils.escapeHtml(hostState.errorMsg)}
              </div>
            ` : ""}

            <div class="toolbar-group" style="margin-bottom:14px;">
              ${!isOnline && !isStarting ? `
                <button class="btn btn-primary btn-lg" onclick="P2P.startHost(false)">▶️ Bật phát kết nối cho Máy phụ</button>
              ` : `
                <button class="btn btn-danger" onclick="P2P.stopHost()">⏹️ Tắt phát kết nối</button>
              `}
              <button class="btn btn-outline" onclick="P2P.regenerateCode()">🔄 Đổi mã QR mới</button>
            </div>

            <div style="padding:14px;border-radius:12px;background:#f8fafc;border:1px solid var(--border);text-align:center;">
              <div class="text-muted" style="font-size:12px;margin-bottom:4px;">Mã kết nối của quán</div>
              <div style="font-size:28px;font-weight:800;letter-spacing:4px;color:var(--primary);margin-bottom:10px;">${Utils.escapeHtml(code)}</div>

              ${joinUrl ? `
                <img src="${buildQrImageUrl(joinUrl)}" alt="QR kết nối máy phụ" style="width:210px;height:210px;border-radius:12px;border:1px solid var(--border);background:#fff;padding:6px;" />
                <div class="text-muted" style="font-size:12px;margin-top:8px;">
                  Dùng camera điện thoại nhân viên quét mã QR này để mở thẳng giao diện <strong>Order Máy phụ</strong>
                </div>
                <div style="margin-top:10px;">
                  <button class="btn btn-soft btn-sm" onclick="P2P.copyJoinLink()">📋 Copy đường link kết nối</button>
                </div>
              ` : `
                <div style="padding:10px;border-radius:8px;background:var(--warning-soft);color:#92400e;font-size:12.5px;text-align:left;">
                  ⚠️ Bạn đang mở file trực tiếp từ ổ đĩa (<code>file://</code>) nên chưa tạo được link QR cho điện thoại khác quét. Khi đẩy web lên <strong>GitHub Pages</strong> (<code>https://...</code>), mã QR sẽ tự động hiện ngay tại đây!
                </div>
              `}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:16px;">
            <div class="card">
              <div class="card-header">
                <div class="card-title">📱 Máy phụ đang kết nối (${clients.length})</div>
                <button class="btn btn-outline btn-sm" onclick="P2P.enterStaffMode('')">Chuyển máy này sang Máy phụ →</button>
              </div>
              <div class="text-muted" style="font-size:12.5px;margin-bottom:10px;">
                Phân quyền cố định: Máy phụ <strong>CHỈ xem được sơ đồ bàn, món trong bàn và gửi order món</strong> — không thể tính tiền, xóa đơn hay xem doanh thu/kho.
              </div>
              ${clients.length === 0
                ? `<div class="text-center text-muted" style="padding:24px 10px;border:1px dashed var(--border);border-radius:10px;">
                     ${isOnline ? "Chưa có điện thoại nhân viên nào kết nối. Hãy quét mã QR bên trái." : "Hãy bấm <strong>Bật phát kết nối</strong> trước để máy phụ có thể tham gia."}
                   </div>`
                : `<div class="table-wrap">
                    <table class="data-table">
                      <thead><tr><th>Nhân viên</th><th>Kết nối lúc</th><th class="text-center">Đơn đã gửi</th><th class="text-right">Thao tác</th></tr></thead>
                      <tbody>
                        ${clients.map(([peerId, info]) => `
                          <tr>
                            <td class="font-bold">📱 ${Utils.escapeHtml(info.staffName)}</td>
                            <td>${Utils.formatTimeOnly(info.connectedAt)}</td>
                            <td class="text-center"><span class="badge badge-info">${info.orderCount || 0}</span></td>
                            <td class="text-right">
                              <button class="btn btn-outline btn-sm text-danger" onclick="P2P.kickClient('${Utils.escapeHtml(peerId)}')">Ngắt</button>
                            </td>
                          </tr>
                        `).join("")}
                      </tbody>
                    </table>
                  </div>`
              }
            </div>

            <div class="card">
              <div class="card-header">
                <div class="card-title">🔔 Đơn vừa nhận từ Máy phụ</div>
                <span class="badge badge-neutral">${hostState.recentLogs.length} lượt</span>
              </div>
              ${hostState.recentLogs.length === 0
                ? `<div class="text-muted" style="font-size:13px;">Chưa có đơn nào gửi từ máy phụ trong phiên này.</div>`
                : `<div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">
                    ${hostState.recentLogs.map((log) => `
                      <div style="padding:8px 10px;border-radius:8px;background:#f8fafc;border:1px solid var(--border);font-size:12.5px;">
                        <div style="display:flex;justify-content:space-between;gap:8px;">
                          <strong>🪑 ${Utils.escapeHtml(log.tableName)} • ${Utils.escapeHtml(log.staffName)}</strong>
                          <span class="text-muted">${Utils.formatTimeOnly(log.time)}</span>
                        </div>
                        <div style="margin-top:2px;">${Utils.escapeHtml(log.summary)}</div>
                      </div>
                    `).join("")}
                  </div>`
              }
            </div>
          </div>
        </div>
      `;
    }
  };

  return {
    startHost,
    stopHost,
    broadcastState,
    kickClient,
    regenerateCode,
    copyJoinLink,
    enterStaffMode,
    exitStaffMode,
    connectStaffToHost,
    editStaffName,
    staffStepCategory,
    staffSelectTable,
    staffAddDraftItem,
    staffUpdateDraftQty,
    staffSetDraftNote,
    staffClearDraft,
    staffSubmitOrder,
    refreshStaffTimers,
    isStaffMode: () => staffState.active,
    setStaffNameSilent(v) {
      staffState.staffName = v;
      localStorage.setItem("fnb_staff_name_v1", v.trim() || "Phục vụ");
    },
    setStaffRoomCodeSilent(v) {
      staffState.roomCode = v.trim().toUpperCase();
    },
    setStaffTab(t) {
      staffState.tab = t;
      renderStaffShell();
    },
    setStaffFilter(k, v) {
      staffState[k] = v;
      renderStaffShell();
    },
    setStaffSelectedTable(id) {
      staffState.selectedTableId = id || null;
      renderStaffShell();
    },
    setStaffSearch(v) {
      staffState.search = v;
      Utils.preserveFocus(renderStaffShell);
    },
    setStaffCategory(c) {
      staffState.category = c;
      renderStaffShell();
    }
  };
})();
