# MetaMate – Autonomous Product Demonstration Agent

## Project Overview
**Product:** MetaMate – "Your demo's best teammate"
**Type:** 24-hour hackathon prototype with production-oriented architecture
**Team:** 4 developers

## Tech Stack (Fixed)
- **Frontend:** React + Vite + TypeScript + Material UI + React Router + Axios + Socket.IO Client + LiveKit React SDK + Zod
- **Backend:** Node.js + Express + TypeScript + MongoDB + Mongoose + Socket.IO + Zod + JWT
- **AI:** Google Gemini API + LiveKit Agents (Node.js) + Gemini Live integration
- **Browser Automation:** Playwright (isolated contexts, validated action registry)
- **Video/Voice:** LiveKit Server SDK + LiveKit Agents
- **Monorepo Tool:** npm workspaces (or pnpm/turborepo)
- **Database:** MongoDB with Mongoose (validated choice for speed)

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
├── README.md
└── .env.example
```

## Three Core Subsystems

### A. META BRAIN (Agent Worker)
- Understand prospect intent, retrieve product knowledge, identify features
- Create demonstration plans, choose tools, generate responses
- Detect uncertainty, request human assistance

### B. BROWSER OPERATOR (Browser Worker)
- Explore product pages, inspect visible UI, identify interactive elements
- Navigate workflows, execute validated actions, verify results
- Report browser state via controlled internal API

### C. TRUST CONTROLLER (Cross-cutting)
- Validate tool inputs, allowed domains, navigation targets
- Enforce action permissions, block unsafe actions, verify execution
- Check answer evidence, apply escalation rules

## Critical Security Rules
- **NO** arbitrary `browser.evaluate()` exposed to LLM
- **NO** unrestricted AI-generated JS/shell execution
- **NO** production credentials or customer data in repo
- **NO** AI/database/LiveKit secrets exposed to frontend
- **NO** static screenshots as substitute for live browser control
- **NO** silent fallback to simulated integrations (label DEMO MODE explicitly)
- **SSRF Prevention:** URL parsing, DNS resolution checks, redirect revalidation
- **Domain Allowlisting:** Per-product explicit allowlist, block localhost/private IPs/cloud metadata/file:// URLs

## Development Commands
```bash
# Install all dependencies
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

## Environment Variables (see .env.example)
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - JWT signing secret
- `GEMINI_API_KEY` - Google Gemini API key
- `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` - LiveKit credentials
- `LIVEKIT_URL` - LiveKit server URL
- `FRONTEND_URL` - Frontend origin for CORS
- `NODE_ENV` - development/production

## Health Checks (Required)
- `GET /health` - Basic liveness
- `GET /api/health` - API health
- `GET /api/health/dependencies` - MongoDB, LiveKit, Gemini connectivity (no credentials exposed)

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

## Definition of Done (Project Complete When)
- [ ] Product URL can be registered
- [ ] Agent explores product & generates intelligence
- [ ] Prospect joins real LiveKit meeting
- [ ] AI participates in conversation + operates browser
- [ ] Browser actions verified (not assumed)
- [ ] AI recognizes limitations & requests human
- [ ] Human joins same meeting, AI resumes after
- [ ] Demo events stored, analytics generated
- [ ] Complete journey works without manual DB intervention

## Fallback Strategy (Hackathon Constraints)
If a feature cannot be implemented: **state limitation honestly, implement best working fallback**
- Deterministic fallback demo mode using explicitly labelled sample product
- Real browser navigation where possible
- Works when LLM quota exhausted
- Never pretend simulated AI action was real

## Key Implementation Principles
1. **Complete one phase at a time** – inspect, explain, implement, test, fix, document, report
2. **No silent failures** – every operation verified, failures reported to agent
3. **Evidence-based** – never invent features/policies, trace every claim to source
4. **Isolation** – separate processes for agent worker & browser worker
5. **Config-driven** – model IDs/providers via env vars, not hardcoded
6. **TypeScript everywhere** – shared types prevent contract drift