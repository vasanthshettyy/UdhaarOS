# UdhaarOS — Features & MVP Guide

> Reference: **HackIgnite 1.0 — PS05 (Offline-First Merchant Credit Ledger & Inventory App)**

---

## Our MVP (In Simple Words)

UdhaarOS is an **offline-first digital khata (credit ledger) and stock app** built for kirana and neighborhood shops.  
Even with **zero internet (airplane mode)**, a shopkeeper can:
1. **Record credit (`Udhaar`) bills and cash payments** for customers.
2. **Automatically deduct sold items from stock** and get low-stock alerts.
3. **Restart the app anytime** without losing a single rupee or item (saved in local SQLite).
4. **Auto-sync cleanly** to the cloud (`Node.js + Express + MongoDB`) when internet returns—without duplicate bills, and with clear conflict resolution if two edits clash.

---

## 1. Features From the Problem Statement (PS05)

### Mandatory Core Features
- **Offline Local Persistence (`expo-sqlite`):**
  - Stores customers, products, credit sales, cash payments, running balances, and audit logs directly on the phone.
  - Works 100% offline with zero network dependency and survives app restarts.
- **Deterministic Sync & Idempotency:**
  - Every offline action is queued in `sync_queue` with a unique `idempotencyKey`, `version`, and timestamp.
  - When internet returns (`expo-network`), queued changes sync automatically to the backend without creating duplicate entries.
  - Conflicting edits are flagged (`conflict`) and can be resolved cleanly in the **Conflict Modal**.
- **Inventory-Linked Billing:**
  - Recording a credit sale automatically reduces each product's stock quantity.
  - Configurable low-stock thresholds trigger alerts and highlight low/out-of-stock items.
- **Payment Reminders & Financial Summaries:**
  - Editable, itemized payment reminder drafts (WhatsApp & SMS) showing recent credit items and total pending balance.
  - Daily and monthly credit vs. cashflow summaries on the Home screen.
- **Complete Activity History & Audit Trail:**
  - Dedicated **Audit / History** tab recording every sale, payment, customer edit, stock adjustment, and sync event with timestamps and before/after values.

### Optional Extensions (From PS05) That We Built
- **Regional-Language Voice Entry (`EN | ಕನ್ನಡ | हिंदी`):**
  - Speak bills or payments hands-free in English (`en-IN`), Kannada (`kn-IN`), or Hindi (`hi-IN`), review/edit the transcript, and auto-fill the bill.
- **UPI Payment Deep-Links in Reminders:**
  - Embeds live `upi://pay?pa=...&am=...` links inside shareable WhatsApp/SMS reminder messages.

---

## 2. Unique Features We Came Up With (Beyond PS05)

1. **Full Trilingual App (`EN | ಕನ್ನಡ | हिंदी`) with Offline Transliteration:**
   - Not just translated buttons—customer names and product names are transliterated offline into Kannada and Hindi scripts (`hindiLocalizer.ts`, `kannadaLocalizer.ts`).
2. **Chotu — Offline Store Assistant:**
   - An instant offline Q&A chatbot over local SQLite (`Today Summary`, `Low Stock`, `Pending Dues`, `High Risk`, `Limit Advice`, `Sync & POS`) that answers in English, Kannada, or Hindi.
3. **Customer Trust Score & Risk Management:**
   - Automatically scores customers (`0–100`: `Reliable`, `Moderate`, `High Risk`) based on payment history and credit limit usage.
   - **Customers & Khata** 3-tab view (`All Khata`, `Reminders`, `High Risk`) with 1-tap **Freeze Limit** and **+ Cash** actions.
   - **Home Screen Pie Chart** showing Customer Credit & Risk breakdown.
4. **Scheduled Payment Reminders:**
   - Set **One-Time**, **Weekly**, or **Monthly** due-date schedules per customer, with **Overdue** and **Due Today** badges on the Reminders tab and Home Attention Strip.
5. **Live Merchant UPI, Custom QR Upload & Scannable Share QR:**
   - Manage multiple UPI IDs and upload a custom shop QR image in Settings; changes propagate live to all reminders.
   - **Share QR** button sends a scannable QR code link alongside the reminder message so customers can scan and pay from any app.
   - **Shop QR** quick modal on Home for walk-in counter payments.
6. **Kirana-Friendly Billing & Restock Shortcuts:**
   - Loose-unit quick chips (`250g`, `500g`, `750g`, `1 kg` / `ml`) during billing.
   - **1-Tap Supplier WhatsApp Reorder** from the Inventory Low/Out-of-Stock tab.
7. **Unified 3-Pill Home Analytics Card:**
   - Compact **Cashflow** (7-day grouped bars + monthly totals), **Customer Risk** (pie chart + limit usage bar), and **Top Stock** (stock health + top 4 selling items) in one clean card.
8. **Web POS Companion (`client/`):**
   - A React + Vite web dashboard connected to the same `server/` API and MongoDB database.

