# Udhaar OS — Design System (`design/DESIGN.md`)

Derived from the uploaded Finance Management UI kit screenshots as **layout and pattern inspiration only**. No kit colours (green/bright blue), sample copy, logos, or budgeting features are used. All data comes from `CONTRACT.md` and `PRD.md`.

## 1. Colour Palette (Overrides Kit Green)

| Token | Hex | Role |
| :--- | :--- | :--- |
| `background` | `#F5F5F7` | App canvas and desktop page background |
| `surface` | `#FFFFFF` | Curved sheet body, cards, modals, table rows |
| `text` | `#1D1D1F` | Primary text, headings, tabular amounts |
| `textSecondary` | `#62626A` | Subtitles, timestamps, metadata, labels |
| `hairline` | `#DEDEE3` | Row dividers and vertical split lines |
| `tint` | `#4A5A8A` | Flat header band, primary CTAs, active pill/tab |
| `tintSoft` | `#ECEEF5` | Pill inputs, bottom tab bar surface, soft icon badges |
| `success` | `#3B7355` | Cash received / synced text & icons |
| `successSoft` | `#EAF2ED` | Synced / payment received badge surface |
| `warning` | `#855D14` | Low stock / offline status |
| `warningSoft` | `#F6F0E3` | Low stock / offline badge surface |
| `danger` | `#A2423C` | Conflicts, over-limit, errors, out of stock |
| `dangerSoft` | `#F7ECEB` | Conflict / error badge surface |

## 2. Layout & Component Patterns

- **Two-tier curved header sheet:** Flat `tint` (`#4A5A8A`) header band with white text meeting a large-radius (`32px`) white content sheet rising below it (used on Login, Home, Customers, Stock, History). On desktop (`lg:+`), the flat `tint` hero card sits cleanly at the top of the workspace inside a crisp rounded container while the left sidebar anchors navigation.
- **Split metric strip:** Two KPIs side-by-side separated by a thin vertical divider, followed by a pill progress bar (`rounded-full`) showing credit/collection ratio.
- **2-up stat cards:** Side-by-side white rounded cards (`rounded-2xl`) with icon badge, label, and tabular INR amount. Clicking toggles/filters between Udhaar and Cash views (borrowing the `Transaction / Income` active card toggle pattern).
- **Pill segmented control:** `tintSoft` track with `tint` solid active pill (`text-white`).
- **3-column ledger rows:** Circular soft icon badge (`40px`) + primary title & timestamp + vertical hairline divider + short status/category label + vertical hairline divider + right-aligned `tabular-nums` amount.
- **Inputs & buttons:** Pill-shaped (`rounded-full` / `rounded-xl`) `tintSoft` inputs with `min-h-11` (44px) touch targets; flat `tint` primary buttons and `tintSoft` secondary buttons.
- **Bottom tab bar (mobile):** `tintSoft` rounded-top surface with 5 icons; active tab sits in a solid `tint` rounded pill with white icon.
- **Typography:** System font stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif`) with `tabular-nums` on all money and stock figures.

## 3. Screen-to-Pattern Mapping

| Udhaar OS Screen | Reference Pattern Used |
| :--- | :--- |
| **Login / Register** | `3.0 - A - Login` & `Create Account`: flat `tint` top band + curved white form sheet, `tintSoft` pill inputs, pill primary/secondary buttons, biometric/Google row. |
| **Home (Dashboard)** | `4 - A - Home` & `Account Balance`: flat `tint` header with split metric row (Total to collect / Today received), pill progress bar, 2-up Udhaar vs Cash cards, segmented filter, 3-column recent entries sheet. |
| **Customers** | `Transaction` list sheet: search input inside curved sheet, 3-column customer rows (initials/icon badge, name & phone, sync state tag, balance & credit-limit bar). |
| **Customer detail** | `Account Balance` header + `Transaction` timeline: balance card in `tint` header, action buttons (Bill, Payment, Reminder), grouped dated ledger rows. |
| **New bill** | `Create Account` form sheet: `tintSoft` pill inputs, segmented Udhaar / Cash toggle, quantity steppers, confirm CTA. |
| **Stock** | `Home` segmented filter (`All` / `Low stock`) + 3-column inventory rows with inline `-1` / `+5` steppers. |
| **History & Sync** | `9.3.0 / 9.3.1 Transaction`: top Total card + 2-up filter cards + grouped month/date audit rows with expandable before/after details. |
| **Reminder sheet** | Curved bottom sheet with editable message, amount card, QR code, and Copy / WhatsApp / UPI link actions. |
| **Sync conflict** | Side-by-side comparison cards inside curved sheet with `dangerSoft` changed-field highlight and Keep mine / Keep server buttons. |
| **Settings & PIN lock** | `Login` header + inset grouped rows with toggles and demo tools; numeric keypad using `tintSoft` circular keys. |
