# Queue Control

A ticket-counter queueing system: a kiosk to take a number, a public
display board, and 5 independent cashier panels — all synced live
across every device on your network.

## Requirements

- [Node.js](https://nodejs.org) installed (v14 or newer). Nothing else —
  no npm install needed, the server uses only Node's built-in modules.

## Run it

```bash
node server.js
```

You'll see:

```
Queue Control server running:
  On this machine:  http://localhost:3000
  On your network:  http://<this-computer's-LAN-IP>:3000
```

- Open `http://localhost:3000` on the computer running the server.
- On every other device (other PCs, tablets, phones) connected to the
  **same Wi-Fi/network**, open `http://<that-computer's-LAN-IP>:3000`
  instead of localhost. To find the LAN IP:
  - Windows: `ipconfig` (look for "IPv4 Address")
  - Mac/Linux: `ifconfig` or `ip addr` (look for something like `192.168.x.x`)

All devices will now show the same live queue state.

## Suggested setup

- **1 kiosk device** (tablet/PC at the entrance) → open the page, stay on
  the **Kiosk** tab.
- **1 display screen** (TV/monitor visible to the waiting area) → open
  the page with `?view=board` appended, e.g.
  `http://192.168.1.20:3000/?view=board`, and stay on that tab.
- **5 cashier devices**, one per counter → open the page with
  `?view=cashier`, e.g. `http://192.168.1.20:3000/?view=cashier`. Each
  cashier uses their own "Window" card and only needs to click the
  buttons under their assigned window.

## Notes

- Priority tickets are always served before regular tickets when a
  cashier clicks **Call next**.
- The priority ticket field lets staff type a custom ticket number
  (e.g. `VIP-1`); leave it blank to auto-generate `P-001`, `P-002`, ...
- Each device announces new calls with a beep + spoken number (uses the
  browser's speech synthesis). Toggle it off per-device with the
  **Announcements** switch — handy so only the display-board device
  actually speaks aloud.
- State is saved to `state.json` next to `server.js`, so restarting the
  server doesn't lose the current queues. Delete that file (or use
  **Reset entire system** in the Cashier Panels tab) to start fresh.
- To keep this running long-term, consider a process manager like
  [`pm2`](https://pm2.keymetrics.io/) (`npx pm2 start server.js`) or
  deploying it to a small always-on server/VPS if devices aren't on
  the same local network.
