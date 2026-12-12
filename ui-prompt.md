# Role
You are a senior product designer and front-end engineer. Build the UI for **Udhaar OS**, an offline-first credit ledger and inventory app for neighbourhood kirana merchants (HackIgnite PS05, 24-hour hackathon).

Read `PRD.md`, `CONTRACT.md` and the PS05 brief before writing anything. `CONTRACT.md` is the source of truth for data. Do not rename fields or change API payloads.

**One override:** this prompt replaces the PRD's "Visual System" section and the visual rules of `intentional-ui`. All behaviour in the PRD still applies.

# Targets and order
1. `mobile/`: React Native with Expo, TypeScript, Expo Router, `expo-sqlite`. Build this first, because the brief is a Mobile Application track. This moves React Native from the PRD's post-hackathon roadmap into the sprint.
2. `client/`: the React + Vite + Tailwind v4 PWA from the PRD, using the same design tokens and screen structure.

Share types and pure logic (`contract.ts`, `upiBuilder.ts`, `voiceParser.ts`). On mobile, keep the PRD's `syncQueue` outbox and atomic-write rules in SQLite. If a data function named in the PRD does not exist yet, add a typed stub in one data file so the UI can be wired later.

# Design direction: quiet, minimal iOS
The user is a shopkeeper standing at a counter, often one-handed, in bright light. Speed and legibility beat decoration. It should feel like Apple's Wallet or Settings apps.

**Tokens**
- Background `#F2F2F7`, surface `#FFFFFF`, text `#1C1C1E`, secondary text `#636366`, hairline `#C6C6C8`
- Tint `#C2410C` (primary actions and selected tab only)
- Money received `#1F7A3A`, low stock `#8A5300`, conflict or error `#C4261D`
- Never rely on colour alone: pair each status with a word or icon.

**Type:** system font (SF on Apple devices, system fallback elsewhere), tabular numbers for money and stock. No web fonts. Large title 34, title 22, body 17, footnote 13. Respect Dynamic Type.

**Layout:** large titles that collapse on scroll, inset grouped lists, 16px margins, 8px spacing grid, 12px group radius, 44px minimum touch targets, safe areas respected. Bottom sheets for create and edit. Segmented controls for two or three choices. Translucent tab bar.

**Do not use:** gradients, drop shadows, glassmorphism cards, hero banners, marketing sections, emoji as icons, or a card around every item.

Light mode only for this sprint.

# Navigation
Five tabs: **Home, Customers, Stock, History, Settings**. A prominent **New bill** button is reachable from every tab. On desktop web (1024px and up), the tabs become a left sidebar and lists become list plus detail.

# Screens
1. **Home:** total to collect (largest element), today and this month (credit given vs cash received), low-stock rows with Restock, top 5 balances. Empty state offers "Load sample store".
2. **Customers:** search, rows with name, phone, balance, credit-limit bar, sync state. Add customer sheet.
3. **Customer detail:** balance header, Bill, Take payment, Send reminder, and a dated ledger with expandable items.
4. **New bill sheet:** segmented Udhaar / Cash. Pick customer, tap products to add, stepper for quantity (cannot exceed stock), balance before and after, one confirm button. A repeat sale should take very few taps. Voice button with Kannada, Hindi and English; recognised values pre-fill the form and the merchant confirms.
5. **Stock:** search, Low stock filter, quick adjust, add and edit sheet with low-stock threshold.
6. **History:** filters (All, Sales, Payments, Stock, Edits, Sync). Each row shows time, action, summary, synced or local, and expands to before and after values. Works offline.
7. **Reminder sheet:** editable itemised message, amount, UPI QR, Copy, WhatsApp, Open UPI link. Label the payment as simulated.
8. **Sync and conflicts:** a small status pill on every screen (Online, Offline, pending count, conflict count). Tapping a conflict opens a sheet comparing "This phone" and "Server", changed fields highlighted, with Keep mine and Keep server.
9. **Settings:** shop profile, sign in, 4-digit PIN, mask phone numbers, and a "Demo tools" group: load sample data, clear data, simulate offline, replay last packet, create conflict.
10. **PIN lock:** full-screen keypad that works offline.

Every screen needs empty, loading, error and offline states. Errors say what happened and what to do next. Use plain sentence case.

# Libraries (use only these)
Everything must be installed and bundled so it works in airplane mode. No CDN loading.

**Mobile**
- `react-native-reanimated`, `react-native-gesture-handler`: sheets and press feedback
- `number-flow-react-native`: balance and total transitions
- `lucide-react-native`: icons
- `expo-haptics`, `expo-blur`, `react-native-qrcode-svg`, `expo-local-authentication`, `expo-secure-store`
- `expo-speech-recognition`: voice entry (needs a development build, not Expo Go)

**Web**
- `@kitlangton/rolling-number`: balances and totals
- `motion`: sheets and transitions
- `lucide-react` for icons, plus at most four animated icons from itshover.com (sync, lock, send, success)
- `thinking-orbs`: only for the voice "listening" state
- `qrcode.react`

Do not add Aceternity, React Bits, Skiper, Lightswind, Canvas UI, gradient packs or anime.js. They are web-oriented or decorative and do not suit this ledger.

**Visual references only:** iOS finance and inventory screens on Mobbin, and Refero Styles. Borrow hierarchy and spacing, never branding or artwork. If you cannot open them, follow this prompt.

# Motion
Animate only in response to an action: sheet open and close, press states, number changes, sync spinner, save confirmation with a light haptic. 150 to 300 ms. No entrance animations on page load. Respect Reduce Motion.

# Privacy
The phone-masking setting applies on every screen, including History and before/after values. Only the reminder share action uses the real number. The PIN lock covers the app when it returns from the background.

# Working method
Work in these steps. After each, run the app, show me screenshots, list what is unfinished, and wait.
1. Tokens and shared components (screen header, grouped list, row, button, sheet, segmented control, status pill, amount)
2. Tabs, Home, Customers, Customer detail
3. New bill and Stock
4. History, sync pill, conflict sheet
5. Reminder, Settings, PIN, voice
6. Web version of the same screens

# Done when
- In airplane mode: record a sale and a payment, force-close, reopen, and balances and stock are correct.
- Reconnect: the pending count clears, replaying a packet changes nothing, and a conflict can be resolved.
- No clipped text or horizontal scroll at 375px width, including with larger text.
- Mobile type-check and web build both pass.
