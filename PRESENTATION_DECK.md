# MetaMate — Presentation Slide Deck Content

> Ready-to-copy slide content (title, bullets, visual cue, and speaker notes) for PowerPoint, Google Slides, Canva, or Gamma.

---

## Slide 1: Title Slide
**Title:** MetaMate  
**Subtitle:** Your Live AI Product Demo Teammate  
**Footer / Tagline:** Instant, interactive product walkthroughs with voice AI and seamless human handoff.

**Speaker Notes:**
"Hi everyone, today we're presenting MetaMate — an AI-powered live product demo platform that turns static demo requests into instant, interactive walkthroughs with a seamless handoff to human sales teammates."

---

## Slide 2: The Problem
**Title:** Why Product Demos Slow Deals Down
- **Long wait times:** Prospects submit a form and wait days for a calendar slot.
- **Passive experiences:** Pre-recorded videos can't answer specific prospect questions or click through real workflows.
- **Wasted sales effort:** Account teams spend hours repeating basic product tours instead of focusing on high-intent buyers.
- **Lost insights:** Questions and objections raised during calls rarely reach the product team in structured form.

**Speaker Notes:**
"Prospects want to see how a product actually works right when they're interested — not three days later. Static videos don't respond to questions, and sales teams end up repeating the same intro walkthroughs."

---

## Slide 3: The Solution — MetaMate
**Title:** Meet MetaMate: AI-Guided Live Product Demos
- **Learns from your live site:** Scrapes your product URL and maps pages, controls, and workflows automatically.
- **Drives the real product:** Operates a real Chromium browser live — navigating, clicking, typing, and scrolling.
- **Speaks & listens in real time:** Explains each screen out loud and answers prospect questions by voice or chat.
- **Brings in a human when needed:** Escalates custom or complex questions to an available Sales teammate inside the **same room**.

**Speaker Notes:**
"MetaMate sits in a shared live room with the prospect, drives the actual web app in a real browser, speaks through the walkthrough, and brings in a Sales teammate whenever a human touch is needed."

---

## Slide 4: Who Uses MetaMate (4 Roles)
**Title:** Built for Every Stakeholder
- **Prospect (No Login):** Requests a demo, opens a private room link, watches the live product, and asks questions.
- **Admin:** Adds product URLs to train AI agents, manages users/roster, and oversees integrations & scheduling.
- **Sales Teammate:** Receives live handoff alerts in the Sales panel and joins the customer's exact room & video call with one click.
- **Product Team:** Reviews post-call AI reports, top customer questions, confusion points, and sentiment trends.

**Visual Cue:** 4 clean role cards side by side.

---

## Slide 5: End-to-End Demo Flow
**Title:** How MetaMate Works in 6 Steps
1. **Train:** Admin registers a product URL → MetaMate scrapes pages, features, and workflows.
2. **Request:** Prospect submits `/request` (or clicks **Book Live Demo** on the product site).
3. **Schedule:** Background cron creates a private UUID room and emails the `/meet/:roomId` link (or prospect joins immediately).
4. **Live AI Tour:** Prospect clicks **Start Demo with Voice** → AI navigates the real product and narrates each step.
5. **Human Handoff:** Prospect clicks **Request teammate** (or asks about custom pricing/enterprise) → Sales clicks **Accept & Join Call** into the same Jitsi video room.
6. **Report & Insights:** Meeting ends (`Leave / End call` or `End meeting`) → AI generates and emails a structured summary report.

**Visual Cue:** Left-to-right 6-step horizontal flow diagram.

---

## Slide 6: Inside the Live Meeting Room
**Title:** Live Meeting Room Experience
- **Left / Main Stage — Live Product Walkthrough:** Real Playwright browser stream refreshed every second with live captions.
- **Right Panel — AI Guide & Voice Chat:** Animated AI avatar, Web Speech voice input (**Mic**), voice narration (**Voice out**), and **Guided tour** controls.
- **Embedded Video Call (Jitsi Meet):** Opens automatically during teammate handoff in a clean 3-column layout with zero UI overlap and no extra Jitsi login prompt.

**Visual Cue:** Screenshot of `/meet/:roomId` showing the 3 columns (Video Call | Live Product Walkthrough | AI Guide & Chat).

---

## Slide 7: Smart Human Handoff
**Title:** Seamless AI-to-Human Escalation
- **Automatic detection:** Triggers when prospects ask about custom setup, contracts, discounts, or request a human/team mate.
- **Availability check:** Checks `calendar_status` and active calls across `SALES` (and `ADMIN`) teammates.
- **Instant in-panel alert:** Sales sees a live **Teammate Request** bar across their dashboard and joins with **Accept & Join Call** (first acceptance wins).
- **One shared room:** Prospect stays in the same session while the Sales teammate joins the live video call and product view.

---

## Slide 8: Post-Call Reports & Product Analytics
**Title:** Turning Every Demo into Product & Sales Intelligence
- **Automated Call Reports (`/reports`):**
  - Features shown during the call
  - Customer needs & requirements
  - Topic-by-topic sentiment
  - Business analysis, open questions, and handoffs
- **Product Analytics (`/analytics`):**
  - Total requests, meetings, and handoff rate
  - Top prospect questions grouped by product agent
  - Confusion points from handoffs and failed actions

---

## Slide 9: Architecture & Tech Stack
**Title:** Free, Local-First Full-Stack Architecture
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router, Axios
- **Backend API:** Node.js, Express 5, `node-cron` scheduler, `nodemailer` SMTP email
- **Database:** SQLite (`node:sqlite` / `DatabaseSync` in WAL mode)
- **AI Engine:** Google Gemini (`@google/generative-ai`) with optional Azure OpenAI fallback & offline `DEMO MODE`
- **Browser Automation:** Playwright Chromium (isolated context per meeting room)
- **Audio & Video:** Browser Web Speech API (`SpeechRecognition` + `speechSynthesis`) + Jitsi Meet (`meet.element.io`)

**Visual Cue:** Architecture box diagram: `React UI` ↔ `Express API` → `Playwright` + `Gemini AI` + `SQLite` + `SMTP / Jitsi`.

---

## Slide 10: Security & Reliability Guardrails
**Title:** Built-In Safety Controls
- **SSRF & Domain Lock:** Blocks `localhost`, `.local`, `.internal`, and private IP ranges; verifies DNS and blocks cross-domain redirects during live demos.
- **Untrusted Page Guardrails:** Website text is treated strictly as reference facts; AI actions are validated by Zod schemas (`ActionSchema`) with no arbitrary `eval` or shell execution.
- **Role-Based Access:** `httpOnly` JWT cookies, bcrypt-hashed passwords, login rate limiting, and separate public vs. team API payloads.
- **Honest Fallback (`DEMO MODE`):** Clearly labeled fallback mode ensures demos keep running even if external sites or LLM quotas are unavailable.

---

## Slide 11: Current Scope & Future Roadmap
**Title:** Known Limits & What's Next
**Current Scope (Hackathon Prototype):**
- Local-first Express + Playwright + SQLite setup (1-second PNG stream, Chrome Web Speech API).
- Fixed team user roster & in-app availability status (external Google Calendar / Microsoft Teams sync not yet connected).

**Next Steps:**
- Live Google Calendar / Outlook availability sync and Google Meet / MS Teams bots.
- WebRTC / WebSocket screen streaming for 30 FPS product video.
- Multi-document knowledge ingestion (PDFs, help centers, Excel feature sheets) and cloud browser workers for full SaaS deployment.

---

## Slide 12: Live Demo & Q&A
**Title:** Live Demo Walkthrough
- **1.** Show Admin Agent setup (`Ready` scraped e-commerce storefront)
- **2.** Submit demo request via **Book Live Demo** → `/request`
- **3.** Join `/meet/:roomId` → **Start Demo with Voice**
- **4.** Ask live questions & watch real browser control
- **5.** **Request teammate** → Sales clicks **Accept & Join Call** → Same video call
- **6.** **Leave / End call** → Review AI report & analytics

**Closing Line:** "Thank you! Happy to take any questions."
