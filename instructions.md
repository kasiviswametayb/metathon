# MetaMate – Setup & Instructions (Free, Local)

## 1. Prerequisites
- Node.js 20+
- Google Chrome (for Web Speech API and Playwright tests)
- Free Gemini API key: https://aistudio.google.com/apikey

## 2. Setup
```bash
npx create-next-app@latest metamate --ts --app --tailwind
cd metamate
npm i playwright better-sqlite3 zod
npm i -D @types/better-sqlite3 tsx
npx playwright install chromium
```

## 3. Environment
Create `.env.example` (committed) and `.env.local` (not committed):

```bash
# .env.example
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.0-flash
PRODUCT_TEST_USER=
PRODUCT_TEST_PASS=
```

Never put production credentials or real customer data here. Use a test account only.

Add to `.gitignore`:
```
.env.local
*.sqlite
```

## 4. Run
```bash
npm run db:seed     # create tables + DEMO MODE sample product
npm run dev         # open http://localhost:3000
```

Playwright runs with `headless: false`, so a browser window opens on your laptop during the demo.

## 5. package.json scripts
```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "typecheck": "tsc --noEmit",
    "lint": "next lint",
    "db:seed": "tsx scripts/seed.ts"
  }
}
```

## 6. Build Order
1. **Skeleton:** Next.js runs, `/api/products` returns data from SQLite, DEMO MODE product seeded.
2. **Explore:** `/api/explore` opens the URL in Playwright, reads nav links and text, asks Gemini for features, saves them.
3. **Tools:** `lib/browser.ts` exposes only `navigateToPage`, `clickElement`, `scrollPage`, `captureScreenshot`. Each returns `{ ok, detail }` after verifying.
4. **Agent turn:** `/api/chat` sends the question + features + last screenshot to Gemini. Gemini returns JSON. Zod validates it. Server runs the tool or returns the reply.
5. **Demo room:** Jitsi iframe, chat panel, screenshot panel polling `/api/screenshot` every second.
6. **Handoff:** out-of-scope answer → `HANDOFF_REQUESTED` event → banner with Jitsi room link.
7. **Summary:** `/summary/[callId]` lists events in time order.

## 7. Jitsi Room
Room URL format: `https://meet.jit.si/metamate-<random-id>`
- Generate the ID once per call (e.g., `crypto.randomUUID()`).
- Use the same URL for prospect and teammate.

## 8. Testing Checklist (run before the demo)
- [ ] `npm run typecheck` passes
- [ ] Add a valid product URL → explore works
- [ ] Add `http://localhost` → rejected
- [ ] Add `http://169.254.169.254` → rejected
- [ ] Each of the 4 tools works on the live URL
- [ ] Turn off Wi-Fi → DEMO MODE runs and is labelled
- [ ] Out-of-scope question → handoff banner appears
- [ ] Backup video recorded

## 9. Commands Reference
```bash
npm run dev          # app (UI + API)
npm run db:seed      # reset sample data
npm run typecheck    # type check
npm run lint         # lint
npm run build        # production build (optional)
```

## 10. Key Rules
- Build one milestone at a time. Test before moving on.
- No silent failures. Every tool result is checked.
- DEMO MODE must be visibly labelled. Never present simulated results as real.
- Keep keys in `.env.local` only.