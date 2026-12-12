# Udhaar OS

Offline-first Progressive Web App (PWA) for neighborhood merchants to record credit sales (*udhaar*), cash payments, and inventory updates without internet connectivity, then sync deterministically to MongoDB on reconnection without duplicate entries.

Built for **HackIgnite 1.0 (PS05)** on a ₹0 open-source stack.

---

## Core Capabilities

* **Offline-First Local Persistence:** All customers, products, ledger entries, audit logs, and queued mutations are stored in browser IndexedDB via Dexie.js. The app shell is precached with Workbox (`vite-plugin-pwa`), so the app boots and operates in Airplane Mode even after a full tab close and restart.
* **Deterministic Sync & Idempotency:** Every offline mutation is queued with a client-generated UUID `idempotencyKey` and `baseVersion`. On reconnection, the Express backend checks `ProcessedMutation` before writing, ignoring replayed packets safely (`duplicate_ignored`).
* **Optimistic Conflict Resolution:** Additive events (credit sales, cash payments, stock deltas) apply as atomic `$inc` deltas so offline sessions never overwrite each other. Mutable edits (customer or product updates) check `baseVersion` against `serverVersion` and open a side-by-side **Conflict Resolution Drawer** (`Keep Local` or `Keep Server`) on mismatch.
* **Inventory-Linked Billing:** Recording a credit sale atomically updates the customer's running balance, deducts sold item quantities from stock, and triggers configurable low-stock alerts.
* **Append-Only Audit Trail:** Logs every sale, payment, stock adjustment, profile edit, sync push, duplicate rejection, and conflict resolution with timestamps and `before`/`after` snapshots (accessible offline and online).
* **UPI Reminders & Regional Voice Entry:** Generates editable, itemized payment reminders with `upi://pay` deep-links, scannable QR codes, and WhatsApp share links. Includes Kannada (`kn-IN`), Hindi (`hi-IN`), and English (`en-IN`) voice pre-fill via the browser Web Speech API.
* **Offline Data Privacy:** Includes JWT merchant authentication, strict `merchantId` tenant isolation, a SHA-256 hashed 4-digit offline PIN app-lock, and a 1-tap PII phone-masking toggle.

---

## Architecture

```text
[React + Vite PWA]
       │
       ▼ (Atomic Local Writes)
[Dexie.js IndexedDB] ──► customers, products, ledgerEntries, auditLogs, syncQueue
       │
       ▼ (Auto-sync on `online` event / Manual Sync)
[Express REST API] ──► POST /api/sync/push (Idempotency Gate + $inc Deltas + Version Lock)
       │               GET  /api/sync/pull
       │               POST /api/sync/resolve
       ▼
[MongoDB Atlas M0] ──► Merchant-scoped collections + compound unique indexes
```

See `CONTRACT.md` for exact IndexedDB schemas, Mongoose models, and REST payloads.

---

## Tech Stack (₹0 Budget)

| Layer | Technology |
| :--- | :--- |
| **Frontend & PWA** | React, Vite, TypeScript, Tailwind CSS v4, `vite-plugin-pwa`, `lucide-react`, `qrcode.react` |
| **Local Database** | Dexie.js (`dexie`, `dexie-react-hooks`) over IndexedDB |
| **Backend API** | Node.js (ESM), Express, Mongoose, Zod, `bcryptjs`, `jsonwebtoken` |
| **Cloud Database & Hosting** | MongoDB Atlas Free (M0), Vercel (Frontend HTTPS + Serverless Functions), Local Laptop Server (`localhost:5000`) |
| **Voice & Reminders** | Browser Web Speech API (`kn-IN` / `hi-IN` / `en-IN`), `upi://pay` URI, `wa.me` share links |

---

## Local Setup

### Prerequisites
* Node.js `20.19+` or `22.12+`
* A free MongoDB Atlas M0 connection string (or local MongoDB instance)

### 1. Configure Environment Variables

Create `server/.env`:
```env
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/udhaar_os
JWT_SECRET=replace-with-32-char-random-string
CLIENT_ORIGIN=http://localhost:5173
```

Create `client/.env`:
```env
VITE_API_URL=http://localhost:5000/api
```

### 2. Run the Backend
```bash
cd server
npm install
npm run dev
```
Verify health at `http://localhost:5000/api/health`.

### 3. Run the Frontend
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Testing True Offline PWA Mode Locally

Service workers precache the full app shell in production builds. To test Airplane Mode and full browser tab restart locally:

```bash
cd client
npm run build
npm run preview
```

1. Open the preview URL (`http://localhost:4173`) in Chrome or Edge.
2. Open DevTools -> **Application** -> **Service Workers** and confirm the worker is active.
3. Switch DevTools -> **Network** to **Offline** (or enable OS Airplane Mode).
4. Record a credit sale, close the tab completely, and reopen `http://localhost:4173`. All balances, stock counts, and pending sync items remain intact.

---

## 4-Minute Judge Demo Flow

1. **Privacy & Seed Data:** Unlock the app with the 4-digit offline PIN, toggle PII phone masking, and click **Load Sample Kirana Store** in Settings.
2. **Offline Billing & Restart:** Enable Airplane Mode, log a credit sale (using Kannada/Hindi Voice Entry or Quick Bill), verify automatic stock deduction and low-stock alert, then close and reopen the tab offline.
3. **Sync, Idempotency & Conflict:** Reconnect to trigger auto-sync. Open **Settings -> Judge Demo Harness**, click **Replay Last Sync Packet** to verify `duplicate_ignored` (zero balance change), then click **Inject Live Server Conflict** and resolve it in the **Conflict Resolution Drawer**.
4. **Audit Trail & UPI Reminder:** Open **Audit** to inspect `before`/`after` snapshots for every event, then open any customer khata and click **Send Reminder** to generate an itemized `upi://pay` QR and WhatsApp draft.

---

## Post-Hackathon Roadmap (v2 Mobile Client)

* **Shared Backend:** Keep the Express + MongoDB REST API (`CONTRACT.md`) unchanged.
* **React Native (Expo):** Port the PWA to Expo + TypeScript + NativeWind, reusing `contract.ts`, `upiBuilder.ts`, and `voiceParser.ts`.
* **Native Persistence & Security:** Swap Dexie IndexedDB for `expo-sqlite` with the same `syncQueue` schema, and add native Android UPI intents plus `expo-local-authentication` biometric/PIN lock.

---

## Design Credit

* Layout patterns (curved header sheet, split metric strip, pill segmented controls, and 3-column ledger rows) were inspired by the [Finance Management Mobile App UI/UX Kit (Community)](https://www.figma.com/design/w3zmT8Lo0WruQoDXrvRKq1/Finance-Management-Mobile-App-UI-UX-Kit-for-Budget-Tracker-Financial-Prototype-Design--Community-?node-id=7020-3430) on Figma. All colours, typography, branding, copy, and data models are original to Udhaar OS.
