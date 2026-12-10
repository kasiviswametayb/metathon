# MetaMate – Autonomous Product Demonstration Agent

**MetaMate** is your demo's best teammate – a 24-hour hackathon prototype with production-oriented architecture built by 4 developers.

## Tech Stack

- **Frontend:** React + Vite + TypeScript + Material UI + React Router + Axios + Socket.IO Client + LiveKit React SDK + Zod
- **Backend:** Node.js + Express + TypeScript + MongoDB + Mongoose + Socket.IO + Zod + JWT
- **AI:** Google Gemini API + LiveKit Agents (Node.js) + Gemini Live integration
- **Browser Automation:** Playwright (isolated contexts, validated action registry)
- **Video/Voice:** LiveKit Server SDK + LiveKit Agents
- **Monorepo Tool:** npm workspaces
- **Database:** MongoDB with Mongoose

## Monorepo Structure

```
metamate/
├── apps/
│   ├── frontend/          # React + Vite
│   ├── api/               # Express + TypeScript
│   ├── agent-worker/      # LiveKit Agent + Gemini reasoning
│   └── browser-worker/    # Playwright automation service
├── packages/
│   ├── shared-types/      # Common TS types, Zod schemas, events
│   ├── validation/        # Shared validation utilities
│   ├── agent-tools/       # Tool contracts for AI agent
│   └── product-intelligence/ # Product knowledge domain models
├── docs/
│   ├── architecture.md
│   ├── api-contracts.md
│   ├── agent-design.md
│   ├── security.md
│   └── testing.md
├── docker-compose.yml
├── .env.example
└── README.md
```

## Development Commands

```bash
npm install

# Start all services (dev)
npm run dev

# Start individual services
npm run dev:frontend    # Vite dev server
npm run dev:api         # Express + nodemon
npm run dev:agent       # LiveKit agent worker
npm run dev:browser     # Playwright browser worker

# Build
npm run build

# Type-check
npm run typecheck

# Lint
npm run lint

# Test
npm run test
```

## Environment Variables

See `.env.example` for required vars:
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - JWT signing secret
- `GEMINI_API_KEY` - Google Gemini API key
- `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` - LiveKit credentials
- `LIVEKIT_URL` - LiveKit server URL
- `FRONTEND_URL` - Frontend origin for CORS
- `NODE_ENV` - development/production

## Phase Execution Order (Strict)

1. **PHASE 0** – Repository Inspection (complete)
2. **PHASE 1** – Foundation (monorepo, TS config, all services, health checks)
3. **PHASE 2** – Product Registration (CRUD + domain allowlisting + SSRF protection)
4. **PHASE 3** – Self-Learning Product Explorer (Playwright + Gemini analysis)
5. **PHASE 4** – Product Intelligence Engine (structured knowledge layer)
5. **PHASE 5** – Autonomous Demonstration Planner (goal-driven, replanning)
6. **PHASE 6** – Controlled Browser Agent (validated tools, verification)
7. **PHASE 7** – Conversational AI Agent (Gemini + LiveKit Agents)
8. **PHASE 8** – Real-Time Video/Voice (LiveKit rooms, screen sharing)
9. **PHASE 9** – Intelligent Human Handoff (escalation engine + specialist invite)
10. **PHASE 10** – Prospect Adaptation Engine (interest tracking + replanning)
11. **PHASE 11** – Demo Analytics (event store + post-demo report)
12. **PHASE 12** – Security & Reliability (hardening, fallback mode)
13. **PHASE 13** – Frontend Experience (polished SaaS UI)
14. **PHASE 14** – End-to-End Validation (12 tests + full scenario)

## Team Ownership

| Member | Primary | Shared |
|--------|---------|--------|
| 1 | Frontend & UX | Integration |
| 2 | Backend, DB, Auth, Analytics | Integration |
| 3 | AI Intelligence, Exploration, Browser Automation | Integration |
| 4 | LiveKit, Voice, Screen Share, Handoff | Integration |

## Git Workflow

```
main ← integration ← feature/frontend
                    ← feature/backend
                    ← feature/ai-agent
                    ← feature/livekit
```

- Small, reviewable commits
- **Never commit:** API keys, secrets, real customer data, production credentials
- Maintain: `.env.example`, README, API contracts, agent tool contracts, test instructions
- Run lint + type-check + tests before merging

## Definition of Done

- [ ] Product URL can be registered
- [ ] Agent explores product & generates intelligence
- [ ] Prospect joins real LiveKit meeting
- [ ] AI participates in conversation + operates browser
- [ ] Browser actions verified (not assumed)
- [ ] AI recognizes limitations & requests human
- [ ] Human joins same meeting, AI resumes after
- [ ] Demo events stored, analytics generated
- [ ] Complete journey works without manual DB intervention

## Fallback Strategy

If a feature cannot be implemented: **state limitation honestly, implement best working fallback**
- Deterministic fallback demo mode using explicitly labelled sample product
- Real browser navigation where possible
- Works when LLM quota exhausted
- Never pretend simulated AI action was real