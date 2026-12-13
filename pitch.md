Executed list client web POS source files

Here is a **Web POS Pitch Deck** + a **Tough Judge Cross-Questions Cheat Sheet** in simple, easy-to-read language:

---

## Part 1: Website (Web POS) Pitch Deck

### Slide 1 — Why We Also Built a Web POS (`client/`)
- **Headline:** **One Shop, Two Screens — Mobile Counter + Desktop Web POS**
- **Simple Story:** A shopkeeper uses the **React Native app** on the move, and the **Web POS** (`React + Vite`) on a counter laptop or tablet—both sharing the exact same `Node.js + MongoDB` backend.

### Slide 2 — Offline-First Even in the Browser (`IndexedDB` / `Dexie.js`)
- Just like SQLite on mobile, our Website stores customers, products, ledger entries, and the sync outbox in **IndexedDB (`dexie.ts`)**.
- If the shop's Wi-Fi drops, the Web POS **keeps billing without freezing** and queues changes in `SyncOutbox`.

### Slide 3 — Core Web POS Pages
1. **Counter (`Counter.tsx`):** Fast billing (`NewBillSheet` / `QuickBillModal`), voice entry, and live totals.
2. **Customers (`Customers.tsx` & `CustomerDetail.tsx`):** Search customers, view balances, and send UPI payment reminders (`ReminderModal`).
3. **Inventory (`Inventory.tsx`):** Stock levels, low-stock highlights, and adjustments.
4. **Sync Outbox (`SyncOutbox.tsx`):** Live view of pending offline mutations, manual sync trigger, and conflict drawer (`ConflictDrawer.tsx`).
5. **Settings & Auth (`Settings.tsx`, `AuthModal.tsx`, `PinLock.tsx`):** Merchant login + counter PIN lock.

### Slide 4 — Multi-Counter Sync & Conflict Demo
- **Mobile + Web Together:** Record a sale on Mobile offline and edit the same customer on Web POS → reconnect both → **version mismatch triggers `ConflictDrawer` / `ConflictModal`** so the merchant chooses the right record instead of losing money.

### Slide 5 — Built-In Sync Simulator (`sync/simulator.ts`)
- Lets judges test **offline mode, duplicate packet replay, and conflicting edits** live in 1 click without needing two physical routers.

---

## Part 2: Judge Cross-Questions & Simple Answers

### 1. *"What happens if the same offline bill is sent twice when the network fluctuates?"*
- **Answer:** Every bill/payment gets a unique **`idempotencyKey`** (UUID) generated on the device before syncing. On the server (`MongoDB`), if that `idempotencyKey` already exists, the server returns the existing record and **never creates a duplicate bill or deducts stock twice**.

### 2. *"What if two devices edit the same customer or stock offline at the same time?"*
- **Answer:** Every record carries a **`version`** number. When a device syncs, it sends its `baseVersion`. If the server's `version` is newer, the server flags a **conflict** instead of silently overwriting. The merchant sees both versions in the **Conflict Modal / Drawer** and picks which one to keep.

### 3. *"What if two offline counters sell the last 2 packets of rice at the same time?"*
- **Answer:** Locally, each device checks `stockQty > 0` before billing. During sync, the server reconciles stock changes and logs the exact before/after values in the **Audit Trail**, so the shopkeeper immediately sees the discrepancy instead of silent negative stock.

### 4. *"Does your Voice Entry and Chatbot (`Chotu`) really work without internet?"*
- **Answer:** Yes. **Chotu** runs 100% locally by querying **SQLite** on the phone—zero cloud LLM or API calls. Voice parsing (`englishVoiceEngine.ts`) and trilingual transliteration (`EN | ಕನ್ನಡ | हिंदी`) also run locally; only the device's built-in speech recognizer (`en-IN` / `kn-IN` / `hi-IN`) needs the offline language pack downloaded on Android.

### 5. *"Do you verify if the customer actually paid via the UPI link or QR?"*
- **Answer:** Per PS05's simulation boundary, real payment gateway webhooks are not required. We generate valid **`upi://pay`** deep-links and scannable QR codes with the exact amount and merchant UPI ID. Once the customer pays at the counter or sends screenshot proof, the merchant taps **`+ Cash`** (1 tap) to record the payment and update the balance.

### 6. *"If someone steals the phone or opens the browser, is the data safe?"*
- **Answer:** All API sync calls require a **JWT token** (stored in `expo-secure-store` on mobile). Every action is also recorded in an immutable **Audit Log** with timestamps and before/after values, so tampering or accidental edits are always traceable.

### 7. *"Why build both a React Native mobile app AND a Web POS in 24 hours?"*
- **Answer:** Both clients share the **same `CONTRACT.md` data schema and `Express + MongoDB` sync API**. This proves our backend is truly **multi-counter ready**—which directly matches PS05's *"Future vision: multi-counter store sync"*.

### 8. *"What if the app is killed mid-transaction while offline?"*
- **Answer:** All local writes in `mutations.ts` run inside **SQLite atomic transactions (`withTransactionAsync`)**—either the customer balance, stock deduction, ledger entry, sync queue item, and audit log **all save together, or none save**. Nothing is ever half-written.