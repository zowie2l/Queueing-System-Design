/* ============================================================
   Queue Control — sync server
   Plain Node.js (no npm install needed). Serves the front end
   and keeps every connected device in sync in real time using
   Server-Sent Events. State is persisted to state.json so a
   restart doesn't wipe the queues.
   ============================================================ */

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const NUM_WINDOWS = 5;
const STATE_FILE = path.join(__dirname, "state.json");
const PUBLIC_DIR = __dirname;

// ---------- state ----------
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

let state = loadState();

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Object.assign(defaultState(), parsed);
  } catch (e) {
    return defaultState();
  }
}

function saveState() {
  fs.writeFile(STATE_FILE, JSON.stringify(state), () => {});
}

function pad(n) { return String(n).padStart(3, "0"); }

// ---------- SSE clients ----------
const clients = new Set();

function broadcast() {
  const payload = `data: ${JSON.stringify(publicState())}\n\n`;
  for (const res of clients) res.write(payload);
  saveState();
}

// hide logIdCounter from clients, it's an internal detail
function publicState() {
  const { logIdCounter, ...rest } = state;
  return rest;
}

// ---------- actions ----------
function issueRegular() {
  state.regularCounter += 1;
  const number = "R-" + pad(state.regularCounter);
  state.regularQueue.push({ number, ts: Date.now() });
  broadcast();
  return { number, position: state.regularQueue.length };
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
  broadcast();
  return { number, position: state.priorityQueue.length };
}

function callNext(winId) {
  const win = state.windows[winId];
  if (!win) return { error: "Unknown window." };

  let ticket = null;
  let type = null;

  if (state.priorityQueue.length > 0) {
    ticket = state.priorityQueue.shift();
    type = "priority";
  } else if (state.regularQueue.length > 0) {
    ticket = state.regularQueue.shift();
    type = "regular";
  } else {
    return { error: "No tickets waiting in either line." };
  }

  win.current = ticket.number;
  win.type = type;
  win.status = "serving";

  state.logIdCounter += 1;
  state.log.unshift({ id: state.logIdCounter, number: ticket.number, winId: Number(winId), ts: Date.now(), kind: "call" });
  while (state.log.length > 12) state.log.pop();

  broadcast();
  return { ok: true };
}

function recall(winId) {
  const win = state.windows[winId];
  if (!win || !win.current) return { error: "This window is not currently serving anyone." };

  state.logIdCounter += 1;
  state.log.unshift({ id: state.logIdCounter, number: win.current, winId: Number(winId), ts: Date.now(), kind: "recall" });
  while (state.log.length > 12) state.log.pop();

  broadcast();
  return { ok: true };
}

function completeService(winId) {
  const win = state.windows[winId];
  if (!win) return { error: "Unknown window." };
  win.current = null;
  win.type = null;
  win.status = "idle";
  broadcast();
  return { ok: true };
}

function skipService(winId) {
  return completeService(winId);
}

function resetSystem() {
  state = defaultState();
  broadcast();
  return { ok: true };
}

// ---------- HTTP ----------
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function serveStatic(req, res, urlPath) {
  const filePath = path.join(PUBLIC_DIR, urlPath === "/" ? "index.html" : urlPath);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end("Not found"); return; }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; if (body.length > 1e6) req.destroy(); });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write(`data: ${JSON.stringify(publicState())}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }

  if (url.pathname === "/api/state" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(publicState()));
    return;
  }

  if (url.pathname === "/api/action" && req.method === "POST") {
    let body;
    try { body = await readBody(req); }
    catch (e) { res.writeHead(400); res.end(JSON.stringify({ error: "Bad request." })); return; }

    const { type, payload = {} } = body;
    let result;
    switch (type) {
      case "issueRegular": result = issueRegular(); break;
      case "issuePriority": result = issuePriority(payload.custom); break;
      case "callNext": result = callNext(payload.winId); break;
      case "recall": result = recall(payload.winId); break;
      case "complete": result = completeService(payload.winId); break;
      case "skip": result = skipService(payload.winId); break;
      case "reset": result = resetSystem(); break;
      default: result = { error: "Unknown action." };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result));
    return;
  }

  if (req.method === "GET") { serveStatic(req, res, url.pathname); return; }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`Queue Control server running:`);
  console.log(`  On this machine:  http://localhost:${PORT}`);
  console.log(`  On your network:  http://<this-computer's-LAN-IP>:${PORT}`);
  console.log(`Open that network address on other devices to keep them in sync.`);
});
