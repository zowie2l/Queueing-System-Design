# Queue Control

A ticket-counter queueing system: a kiosk to take a number, a public
display board, and 5 independent cashier panels — all synced live
across every device on your network.

## Requirements

- XAMPP with Apache and PHP enabled.
- No extra npm install is needed.

## Run it

1. Place this folder in your XAMPP htdocs directory, for example:
   `C:/xampp/htdocs/queueing`
2. Start Apache in XAMPP.
3. Open the app at:
   `http://localhost/queueing/`

If you want to access it from another device on the same network, use your PC's local IP address instead of `localhost`.

## Suggested setup

- **1 kiosk device** (tablet/PC at the entrance) → open the page, stay on
  the **Kiosk** tab.
- **1 display screen** (TV/monitor visible to the waiting area) → open
  the page with `?view=board` appended, e.g.
  `http://192.168.1.20/queueing/?view=board`, and stay on that tab.
- **5 cashier devices**, one per counter → open the page with
  `?view=cashier`, e.g. `http://192.168.1.20/queueing/?view=cashier`. Each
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
- State is saved to `data/queue_state.json`, so restarting Apache does not
  lose the current queues. Delete that file (or use **Reset entire system**
  in the Cashier Panels tab) to start fresh.
