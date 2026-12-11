# MetaMate — End-to-End Flow & API Reference

## 1. Tech Stack & External APIs / Services Used

| Layer | Technology / Service | Where Used |
|---|---|---|
| **Frontend** | React 19, Vite, TypeScript, Tailwind CSS, React Router, Axios | `metamate/src/` |
| **Backend** | Node.js, Express 5, TypeScript (`tsx`) | `metamate/server/` |
| **Database** | SQLite via built-in `node:sqlite` (`DatabaseSync`, WAL mode) | `metamate/server/lib/db.ts` |
| **AI / LLM** | Google Gemini API (`@google/generative-ai`, `GEMINI_MODEL`), optional Azure OpenAI fallback (`completeJson`) | `metamate/server/lib/gemini.ts` |
| **Browser Automation & Scraping** | Playwright Chromium (`headless: false`) | `metamate/server/lib/browser.ts`, `knowledge.ts`, `live.ts` |
| **Voice (STT / TTS)** | Browser Web Speech API (`SpeechRecognition` + `window.speechSynthesis`) | `metamate/src/pages/MeetingPage.tsx` |
| **Video Conferencing** | Jitsi Meet iframe (`https://meet.element.io/metamate-<roomId>`, configurable via `JITSI_BASE_URL`) | `metamate/server/api/meetings.ts`, `MeetingPage.tsx` |
| **Email & Scheduler** | `nodemailer` (SMTP / Brevo / Mailtrap) + `node-cron` | `metamate/server/lib/email.ts`, `scheduler.ts` |
| **Auth** | `bcryptjs` + JWT in `httpOnly` cookie (`8h` expiry) | `metamate/server/lib/auth.ts` |

---

## 2. End-to-End Application Flow

### Step 1: Agent Creation & Website Scraping (Admin)
1. Admin signs in at `/login` (`POST /api/auth/login`) and opens `/agents/new`.
2. Admin submits product name + public URL (`POST /api/agents`).
3. Backend validates URL against SSRF/private IPs (`validateProductUrlAsync` in `server/lib/validate.ts`).
4. Playwright opens the URL, extracts page title, links, controls, workflows, and body text (`server/lib/browser.ts`, `server/lib/knowledge.ts`), and stores `knowledge_sources`, `features`, `kb_pages`, and `kb_workflows` in SQLite.
5. Admin can re-scrape anytime via `POST /api/sources`.

### Step 2: Prospect Demo Request (Public)
1. Prospect opens `/request` (`GET /api/requests/agents` populates products).
2. Prospect submits name, email, product agent, and preferred time (`POST /api/requests`), creating a `pending` request.
3. Prospect can either wait for the scheduled email link or click instant join (`POST /api/requests/:id/join-now`).

### Step 3: Background Scheduler & Email Delivery
1. `node-cron` (`runSchedulerOnce` in `server/lib/scheduler.ts`, default `*/5 * * * *`) picks up `pending` requests.
2. Creates a UUID `room_id` and `meetings` row (`status = 'scheduled'`), updates `requests.status = 'scheduled'`, and emails `/meet/<room_id>` via `nodemailer`.
3. Admin can also trigger the scheduler immediately (`POST /api/scheduler/run`).

### Step 4: Live Meeting Room (`/meet/:roomId`)
1. Prospect (no login) or logged-in team member opens `/meet/:roomId` (`GET /api/meetings/:roomId`).
   - Prospects only receive `{ status, agentDisplayName, jitsiUrl, hasHumanParticipant, chatMessages }`.
   - Team users also receive `meeting`, `request`, `agent`, `features`, `knowledge`, `participants`, and `assignedOwner`.
2. On first join (`scheduled` → `live`), `CLIENT` and `AI` participant rows are created and `startLiveRoom()` opens the product URL in Playwright and captures PNG screenshots every `1s` (`GET /api/meetings/:roomId/screenshot`).
3. Prospect clicks **Start Demo with Voice** (unlocks browser `window.speechSynthesis` audio) → triggers `POST /api/meetings/:roomId/walkthrough/plan` and executes steps one by one via `POST /api/meetings/:roomId/walkthrough/step`.

### Step 5: Live Q&A & Browser Control
1. Prospect asks by text or Chrome **Mic** (`POST /api/meetings/:roomId/ask`).
2. Backend checks:
   - **Out-of-scope keywords** (`price`, `cost`, `custom`, `quote`, `enterprise`, `discount`, `teammate`, `team mate`, `human`, etc.) → triggers human handoff.
   - **LLM / Playbook / Workflow match** → returns one tool action (`navigateToPage`, `clickElement`, `typeIntoField`, `scrollPage`, `zoomPage`, `say`, or `handoff`), executes it in Playwright, refreshes the screenshot, and speaks the reply.

### Step 6: Teammate Handoff (Invite & Join Same Call)
1. Triggered by the prospect (**Request teammate** button or chat phrase) or by `SALES`/`ADMIN` (**Bring in teammate** → `POST /api/meetings/:roomId/handoff`).
2. `sendHandoffInvites()` checks `calendar_status` and active calls on `SALES` users (falling back to `ADMIN`), assigns an owner, creates single-use 10-minute invite tokens in `invitations`, emails `/invite/<token>`, sets `meetings.status = 'handoff'`, and auto-opens the Jitsi Video Call panel.
3. Logged-in `SALES`/`ADMIN` users see a live **Teammate Request** bar at the top of their panel (`GET /api/invitations`) or open `/invite/:token` (`GET /api/invitations/:token`).
4. Clicking **Accept & Join Call** (`POST /api/invitations/:token/accept`) adds the `HUMAN` participant (first acceptance wins), closes other pending invites, and redirects to `/meet/<roomId>` into the same Jitsi room.

### Step 7: End Meeting, Report & Analytics
1. **Prospect** clicks **Leave / End call** (`POST /api/meetings/:roomId/leave`) or **Sales/Admin** clicks **End meeting** (`POST /api/meetings/:roomId/end`).
2. Meeting/request status becomes `ended`, open invites are closed, Playwright session stops (`stopLiveRoom`), and `generateAndSendReport()` generates JSON insights (`features_shown`, `customer_needs`, `requirements`, `sentiment`, `business_analysis`, `handoffs`, `open_questions`) via Gemini or fallback and emails the summary.
3. Team members review reports at `/reports` (`GET /api/reports`, `GET /api/reports/:meetingId`) and cross-meeting metrics at `/analytics` (`GET /api/analytics/summary`, `GET /api/analytics/questions`).

---

## 3. REST API Reference (Base URL: `/api`)

Standard response envelope:
- Success: `{ "ok": true, "data": ... }`
- Error: `{ "ok": false, "error": { "code": "...", "message": "..." } }`

### Health
| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | Server health check (`{ ok: true }`) |
| `GET` | `/api/health` | Public | API health check (`{ ok: true }`) |

### Authentication (`/api/auth`)
| Method | Endpoint | Auth | Body / Notes |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public | `{ email, password }` → sets `httpOnly` JWT cookie (`token`) |
| `POST` | `/api/auth/logout` | Public | Clears `token` cookie |
| `GET` | `/api/auth/me` | Session | Returns `{ id, name, email, role }` (`401` if not logged in) |

### Agents & Knowledge Sources (`/api/agents`, `/api/sources`)
| Method | Endpoint | Auth | Body / Notes |
|---|---|---|---|
| `GET` | `/api/agents` | `ADMIN`, `SALES`, `PRODUCT` | List all agents with sources & feature counts |
| `POST` | `/api/agents` | `ADMIN` | `{ name, url \| source: { type, origin }, scrapeLevel?, demoCredentials? }` → scrapes & extracts features |
| `GET` | `/api/agents/:id` | `ADMIN`, `SALES`, `PRODUCT` | Agent details, knowledge sources, features, pages, workflows |
| `DELETE` | `/api/agents/:id` | `ADMIN` | Deletes agent and related data |
| `POST` | `/api/sources` | `ADMIN` | `{ agentId, url, scrapeLevel? }` → re-scrapes product URL |

### Demo Requests & Scheduler (`/api/requests`, `/api/scheduler`)
| Method | Endpoint | Auth | Body / Notes |
|---|---|---|---|
| `GET` | `/api/requests/agents` | Public | Minimal agent list (`id, name, status`) for request dropdown |
| `POST` | `/api/requests` | Public | `{ prospect_name, prospect_email, agent_id, preferred_time? }` → saves `pending` |
| `POST` | `/api/requests/:id/join-now` | Public | Instantly creates/returns `{ roomId, meetPath }` |
| `GET` | `/api/requests` | `ADMIN`, `SALES`, `PRODUCT` | List requests (optional `?status=pending\|scheduled\|live\|ended`) |
| `POST` | `/api/scheduler/run` | `ADMIN` | Runs `runSchedulerOnce()` immediately |
| `GET` | `/api/scheduler/status` | `ADMIN` | Returns `{ pending, scheduled }` counts |

### Live Meetings (`/api/meetings`)
| Method | Endpoint | Auth | Body / Notes |
|---|---|---|---|
| `GET` | `/api/meetings` | `ADMIN`, `SALES`, `PRODUCT` | List all meetings |
| `GET` | `/api/meetings/:roomId` | Public / Team | Prospect view (`status, agentDisplayName, jitsiUrl, hasHumanParticipant, chatMessages`) or full team view |
| `POST` | `/api/meetings/:roomId/walkthrough/plan` | Public (room link) | Generates 3–5 step guided tour plan `{ steps, demoMode }` |
| `POST` | `/api/meetings/:roomId/walkthrough/step` | Public (room link) | `{ step, question?, alreadySaid? }` → runs step, refreshes screenshot, returns `{ tool, reply, url, title, result, demoMode }` |
| `POST` | `/api/meetings/:roomId/ask` | Public (room link) | `{ question, prior? }` → answers or drives browser / triggers handoff |
| `POST` | `/api/meetings/:roomId/handoff` | `ADMIN`, `SALES` | `{ reason? }` → assigns owner, emails invites, returns `{ status: 'handoff', invites, assignedOwner }` |
| `POST` | `/api/meetings/:roomId/invite` | `ADMIN`, `SALES` | `{ reason? }` → sends handoff invites to roster |
| `POST` | `/api/meetings/:roomId/leave` | Public (room link) | Ends call for requester, stops browser, generates & emails report |
| `POST` | `/api/meetings/:roomId/end` | `ADMIN`, `SALES` | Ends meeting, stops browser, returns `{ meetingId, status: 'ended', reportId, report, demoMode }` |
| `GET` | `/api/meetings/:roomId/events` | `ADMIN`, `SALES`, `PRODUCT` | Meeting event timeline |
| `GET` | `/api/meetings/:roomId/participants` | `ADMIN`, `SALES`, `PRODUCT` | Active/past meeting participants |
| `GET` | `/api/meetings/:roomId/screenshot` | Public (room link) | Latest live product PNG (`204` if not ready yet) |

### Handoff Invitations (`/api/invitations`)
| Method | Endpoint | Auth | Body / Notes |
|---|---|---|---|
| `GET` | `/api/invitations` | `SALES`, `ADMIN` | Active pending (`sent`) handoff invites for dashboard panel |
| `GET` | `/api/invitations/:token` | `SALES`, `ADMIN` | Invite metadata (`prospectName, agentName, status, expiresAt`) |
| `POST` | `/api/invitations/:token/accept` | `SALES`, `ADMIN` | Accepts invite (first wins), returns `{ status: 'accepted', roomId, meetingId }` |
| `POST` | `/api/invitations/:token/decline` | `SALES`, `ADMIN` | Declines invite; emails team if all invites declined |

### Reports, Analytics, Users, Integrations & Mail
| Method | Endpoint | Auth | Body / Notes |
|---|---|---|---|
| `GET` | `/api/reports` | `ADMIN`, `SALES`, `PRODUCT` | List generated post-call reports |
| `GET` | `/api/reports/:meetingId` | `ADMIN`, `SALES`, `PRODUCT` | Full report JSON + meeting, request, participants, invitations |
| `GET` | `/api/analytics/summary` | `ADMIN`, `SALES`, `PRODUCT` | Totals, handoff rate, top questions, confusion points |
| `GET` | `/api/analytics/questions` | `PRODUCT`, `ADMIN` | Questions grouped by agent |
| `GET` | `/api/users` | `ADMIN` | List team users (`id, name, email, role, calendar_status`) |
| `POST` | `/api/users` | `ADMIN` | `{ name, email, role, password }` → creates team user |
| `PATCH` | `/api/users/:id/availability` | `ADMIN` or self | `{ calendar_status: 'available' \| 'busy' }` |
| `DELETE` | `/api/users/:id` | `ADMIN` | Deletes user (cannot self-delete) |
| `GET` | `/api/integrations` | `ADMIN`, `SALES`, `PRODUCT` | Lists Jitsi / Google Meet / Teams connection status |
| `POST` | `/api/integrations/:provider/connect` | `ADMIN` | Updates provider connection status |
| `POST` | `/api/mail/send` | Public | `{ to, subject, text?, html? }` → sends email via `nodemailer` |
