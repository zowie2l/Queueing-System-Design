/* ============================================================
   Queue Control — front-end-only app logic
   The page stores its queue state in localStorage, so it runs
   without a server, PHP API, or Node backend. Multiple tabs on
   the same browser can stay in sync through the storage event.
   The "Announcements" preference is kept locally per device.
   ============================================================ */

(function () {
  "use strict";

  const NUM_WINDOWS = 5;
  const SOUND_KEY = "qc_sound_enabled";
  const STORAGE_KEY = "qc_frontend_state_v1";
  const SELECTED_WINDOW_KEY = "qc_selected_window";

  let state = null;
  let lastSeenLogId = 0;
  let activeWinId = null;

  function soundEnabled() { return localStorage.getItem(SOUND_KEY) !== "false"; }
  function pad(n) { return String(n).padStart(3, "0"); }

  function defaultState() {
    const windows = {};
    for (let i = 1; i <= NUM_WINDOWS; i++) windows[i] = { current: null, type: null, status: "idle" };
    return {
      regularQueue: [],
      priorityQueue: [],
      regularCounter: 0,
      priorityCounter: 0,
      windows,
      log: [],
      logIdCounter: 0,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
    } catch (e) {
      return defaultState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function syncFromStorage() {
    state = loadState();
    lastSeenLogId = state.log.length ? state.log[0].id : 0;
    render();
    announceNewCalls();
  }

  function announceNewCalls() {
    if (!state.log || state.log.length === 0) return;
    const newest = state.log[0];
    if (newest.id <= lastSeenLogId) return;
    const toAnnounce = state.log.filter((entry) => entry.id > lastSeenLogId).reverse();
    lastSeenLogId = newest.id;
    toAnnounce.forEach((entry) => {
      announce(entry.number, entry.winId);
      flashBoardWindow(entry.winId);
    });
  }

  // ---------- ticket issuing ----------
  function issueRegular() {
    state.regularCounter += 1;
    const number = "R-" + pad(state.regularCounter);
    state.regularQueue.push({ number, ts: Date.now() });
    saveState();
    render();
    showTicket({ number, position: state.regularQueue.length }, "regular");
  }

  function issuePriority(custom) {
    let number;
    if (custom && String(custom).trim()) {
      number = String(custom).trim().toUpperCase().slice(0, 12);
    } else {
      state.priorityCounter += 1;
      number = "P-" + pad(state.priorityCounter);
    }
    state.priorityQueue.push({ number, ts: Date.now() });
    saveState();
    render();
    showTicket({ number, position: state.priorityQueue.length }, "priority");
  }

  // ---------- cashier actions ----------
  function callNext(winId) {
    const win = state.windows[winId];
    if (!win) return;

    let ticket = null;
    let type = null;

    if (state.priorityQueue.length > 0) {
      ticket = state.priorityQueue.shift();
      type = "priority";
    } else if (state.regularQueue.length > 0) {
      ticket = state.regularQueue.shift();
      type = "regular";
    } else {
      flashMessage("No tickets waiting in either line.");
      return;
    }

    win.current = ticket.number;
    win.type = type;
    win.status = "serving";

    state.logIdCounter += 1;
    state.log.unshift({ id: state.logIdCounter, number: ticket.number, winId: Number(winId), ts: Date.now(), kind: "call" });
    while (state.log.length > 12) state.log.pop();

    saveState();
    render();
    announceNewCalls();
  }

  function recall(winId) {
    const win = state.windows[winId];
    if (!win || !win.current) {
      flashMessage("This window is not currently serving anyone.");
      return;
    }

    state.logIdCounter += 1;
    state.log.unshift({ id: state.logIdCounter, number: win.current, winId: Number(winId), ts: Date.now(), kind: "recall" });
    while (state.log.length > 12) state.log.pop();

    saveState();
    render();
    announceNewCalls();
  }

  function completeService(winId) {
    const win = state.windows[winId];
    if (!win) return;
    win.current = null;
    win.type = null;
    win.status = "idle";
    saveState();
    render();
  }

  function skipService(winId) { completeService(winId); }

  function resetSystem() {
    state = defaultState();
    lastSeenLogId = 0;
    saveState();
    render();
  }

  // ---------- audio / speech (per-device) ----------
  let audioCtx = null;
  function beep() {
    if (!soundEnabled()) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.2, audioCtx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.5);
    } catch (e) { /* ignore */ }
  }

  function announce(number, winId) {
    beep();
    if (!soundEnabled()) return;
    if (!("speechSynthesis" in window)) return;
    const spoken = String(number).replace(/-/g, " ");
    const utter = new SpeechSynthesisUtterance(`Number ${spoken}, please proceed to window ${winId}.`);
    utter.rate = 0.95;
    setTimeout(() => window.speechSynthesis.speak(utter), 350);
  }

  function flashMessage(msg) {
    const el = document.createElement("div");
    el.textContent = msg;
    el.style.position = "fixed";
    el.style.bottom = "20px";
    el.style.left = "50%";
    el.style.transform = "translateX(-50%)";
    el.style.background = "#1f293a";
    el.style.color = "#e9ecf3";
    el.style.border = "1px solid #2b3548";
    el.style.padding = "10px 16px";
    el.style.borderRadius = "8px";
    el.style.fontSize = "13px";
    el.style.zIndex = "999";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // ---------- rendering ----------
  const els = {};

  function cacheEls() {
    els.regWaitingCount = document.getElementById("regWaitingCount");
    els.priWaitingCount = document.getElementById("priWaitingCount");
    els.boardRegCount = document.getElementById("boardRegCount");
    els.boardPriCount = document.getElementById("boardPriCount");
    els.boardGrid = document.getElementById("boardGrid");
    els.windowSelect = document.getElementById("windowSelect");
    els.windowSelectGrid = document.getElementById("windowSelectGrid");
    els.cashierSingle = document.getElementById("cashierSingle");
    els.cashierPanelWrap = document.getElementById("cashierPanelWrap");
    els.btnSwitchWindow = document.getElementById("btnSwitchWindow");
    els.tickerTrack = document.getElementById("tickerTrack");
    els.ticketOut = document.getElementById("ticketOut");
    els.ticketCard = document.getElementById("ticketCard");
    els.ticketLineLabel = document.getElementById("ticketLineLabel");
    els.ticketNumber = document.getElementById("ticketNumber");
    els.ticketPosition = document.getElementById("ticketPosition");
    els.ticketTime = document.getElementById("ticketTime");
  }

  function buildBoardGrid() {
    let html = "";
    for (let i = 1; i <= NUM_WINDOWS; i++) {
      html += `
        <div class="board-panel" id="boardPanel-${i}">
          <div class="board-panel-label">Window ${pad(i)}</div>
          <div class="flap" id="boardFlap-${i}">--</div>
          <div class="board-panel-status" id="boardStatus-${i}">Idle</div>
        </div>`;
    }
    els.boardGrid.innerHTML = html;
  }

  function buildWindowSelect() {
    let html = "";
    for (let i = 1; i <= NUM_WINDOWS; i++) {
      html += `
        <button class="window-select-btn" data-win="${i}">
          <span class="window-select-num">${pad(i)}</span>
          <span class="window-select-label">Window ${pad(i)}</span>
        </button>`;
    }
    els.windowSelectGrid.innerHTML = html;
    els.windowSelectGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-win]");
      if (!btn) return;
      selectWindow(btn.getAttribute("data-win"));
    });
    els.btnSwitchWindow.addEventListener("click", showWindowSelect);
  }

  function selectWindow(winId) {
    localStorage.setItem(SELECTED_WINDOW_KEY, winId);
    showCashierPanel(winId);
  }

  function showWindowSelect() {
    activeWinId = null;
    els.windowSelect.hidden = false;
    els.cashierSingle.hidden = true;
  }

  function showCashierPanel(winId) {
    activeWinId = winId;
    els.cashierPanelWrap.innerHTML = `
      <div class="cashier-panel cashier-panel--solo">
        <div class="cashier-panel-head">
          <h3>Window ${pad(winId)}</h3>
          <span class="status-pill" id="pillStatus-${winId}">Idle</span>
        </div>
        <div class="cashier-current" id="cashierCurrent-${winId}">—</div>
        <div class="cashier-queue-info">
          <span>Priority: <b id="pillPriCount-${winId}">0</b></span>
          <span>Regular: <b id="pillRegCount-${winId}">0</b></span>
        </div>
        <div class="cashier-actions">
          <button class="cbtn" data-action="recall" data-win="${winId}">Recall</button>
          <button class="cbtn danger" data-action="skip" data-win="${winId}">Skip</button>
          <button class="cbtn" data-action="complete" data-win="${winId}" style="grid-column:1/-1;">Mark complete</button>
          <button class="cbtn primary" data-action="next" data-win="${winId}">Call next</button>
        </div>
      </div>`;
    els.cashierPanelWrap.removeEventListener("click", onCashierAction);
    els.cashierPanelWrap.addEventListener("click", onCashierAction);
    els.windowSelect.hidden = true;
    els.cashierSingle.hidden = false;
    render();
  }

  function restoreWindowSelection() {
    const saved = localStorage.getItem(SELECTED_WINDOW_KEY);
    if (saved && Number(saved) >= 1 && Number(saved) <= NUM_WINDOWS) {
      showCashierPanel(saved);
    } else {
      showWindowSelect();
    }
  }

  function onCashierAction(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const winId = btn.getAttribute("data-win");
    const action = btn.getAttribute("data-action");
    if (action === "next") callNext(winId);
    if (action === "recall") recall(winId);
    if (action === "complete") completeService(winId);
    if (action === "skip") skipService(winId);
  }

  function flashBoardWindow(winId) {
    const flap = document.getElementById(`boardFlap-${winId}`);
    if (!flap) return;
    flap.classList.remove("flash");
    void flap.offsetWidth;
    flap.classList.add("flash");
  }

  function showTicket({ number, position }, type) {
    els.ticketLineLabel.textContent = type === "priority" ? "LINE P — PRIORITY" : "LINE R — REGULAR";
    els.ticketNumber.textContent = number;
    const ahead = Math.max(position - 1, 0);
    els.ticketPosition.textContent =
      ahead === 0 ? "You are next in line" : `${ahead} ${ahead === 1 ? "person" : "people"} ahead of you`;
    els.ticketTime.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    els.ticketOut.hidden = false;
    els.ticketCard.style.animation = "none";
    void els.ticketCard.offsetWidth;
    els.ticketCard.style.animation = "";
  }

  function setupTabs() {
    const tabBtns = document.querySelectorAll(".tab-btn");
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const view = btn.getAttribute("data-view");
        tabBtns.forEach((b) => {
          b.classList.toggle("is-active", b === btn);
          b.setAttribute("aria-selected", b === btn ? "true" : "false");
        });
        document.querySelectorAll(".view").forEach((v) => v.classList.remove("is-active"));
        document.getElementById(`view-${view}`).classList.add("is-active");
      });
    });

    const params = new URLSearchParams(window.location.search);
    const requested = params.get("view");
    if (requested && document.getElementById(`view-${requested}`)) {
      document.querySelector(`.tab-btn[data-view="${requested}"]`).click();
    }
  }

  function render() {
    if (!state) state = loadState();
    const regQueue = state.regularQueue || [];
    const priQueue = state.priorityQueue || [];
    const windows = state.windows || {};
    const log = state.log || [];

    if (els.regWaitingCount) els.regWaitingCount.textContent = regQueue.length;
    if (els.priWaitingCount) els.priWaitingCount.textContent = priQueue.length;
    if (els.boardRegCount) els.boardRegCount.textContent = regQueue.length;
    if (els.boardPriCount) els.boardPriCount.textContent = priQueue.length;

    for (let i = 1; i <= NUM_WINDOWS; i++) {
      const win = windows[i] || { current: null, type: null, status: "idle" };
      const flap = document.getElementById(`boardFlap-${i}`);
      const statusEl = document.getElementById(`boardStatus-${i}`);
      const panel = document.getElementById(`boardPanel-${i}`);
      const cCurrent = document.getElementById(`cashierCurrent-${i}`);
      const cPill = document.getElementById(`pillStatus-${i}`);

      if (flap) {
        flap.textContent = win.current || "--";
        flap.classList.toggle("is-active", !!win.current);
        flap.classList.toggle("is-priority", win.type === "priority");
        flap.classList.toggle("is-regular", win.type === "regular");
      }
      if (statusEl) statusEl.textContent = win.current ? `Serving · ${win.type}` : "Idle";
      if (panel) {
        panel.classList.toggle("is-serving", win.status === "serving" && win.type === "regular");
        panel.classList.toggle("is-priority-serving", win.status === "serving" && win.type === "priority");
      }
      if (cCurrent) {
        cCurrent.textContent = win.current || "—";
        cCurrent.classList.toggle("is-regular", win.type === "regular");
        cCurrent.classList.toggle("is-priority", win.type === "priority");
      }
      if (cPill) {
        cPill.textContent = win.current ? (win.type === "priority" ? "Priority" : "Serving") : "Idle";
        cPill.classList.toggle("is-idle", !win.current);
        cPill.classList.toggle("is-serving", !!win.current && win.type === "regular");
        cPill.classList.toggle("is-priority", !!win.current && win.type === "priority");
      }
      const priCountEl = document.getElementById(`pillPriCount-${i}`);
      const regCountEl = document.getElementById(`pillRegCount-${i}`);
      if (priCountEl) priCountEl.textContent = priQueue.length;
      if (regCountEl) regCountEl.textContent = regQueue.length;
    }

    if (els.tickerTrack) {
      if (log.length === 0) {
        els.tickerTrack.innerHTML = `<span class="ticker-empty">No calls yet</span>`;
      } else {
        els.tickerTrack.innerHTML = log
          .map((entry) => `<span class="entry"><b>${entry.number}</b> → Window ${pad(entry.winId)}</span>`)
          .join("");
      }
    }
  }

  function setupKiosk() {
    document.getElementById("btnTakeRegular").addEventListener("click", issueRegular);
    document.getElementById("btnTakePriority").addEventListener("click", () => {
      const input = document.getElementById("customNumberInput");
      issuePriority(input.value);
      input.value = "";
    });
  }

  function setupAdmin() {
    document.getElementById("btnReset").addEventListener("click", () => {
      if (confirm("Reset all queues, counters, and window states? This cannot be undone.")) {
        resetSystem();
      }
    });
  }

  function setupSoundToggle() {
    const toggle = document.getElementById("soundToggle");
    toggle.checked = soundEnabled();
    toggle.addEventListener("change", () => {
      localStorage.setItem(SOUND_KEY, toggle.checked ? "true" : "false");
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    cacheEls();
    buildBoardGrid();
    buildWindowSelect();
    restoreWindowSelection();
    setupTabs();
    setupKiosk();
    setupAdmin();
    setupSoundToggle();

    state = loadState();
    lastSeenLogId = state.log.length ? state.log[0].id : 0;
    render();

    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) {
        syncFromStorage();
      }
    });
  });
})();
