# MetaMate Development Instructions

## Quick Start
```bash
# Initialize monorepo (run from Hakaton root)
npm init -w apps/frontend apps/api apps/agent-worker apps/browser-worker packages/shared-types packages/validation packages/agent-tools packages/product-intelligence

# Install all dependencies
npm install

# Start all services in development
npm run dev
```

## Project Structure
```
metamate/
├── apps/
│   ├── frontend/          # React + Vite (port 5173)
│   ├── api/               # Express + TypeScript (port 3001)
│   ├── agent-worker/      # LiveKit Agent + Gemini (port 3002)
│   └── browser-worker/    # Playwright automation (port 3003)
├── packages/
│   ├── shared-types/      # Common TS types, Zod schemas
│   ├── validation/        # Shared validation utilities
│   ├── agent-tools/       # Tool contracts for AI agent
│   └── product-intelligence/ # Product knowledge models
└── docs/
```

## Phase-by-Phase Execution

### PHASE 1 – Foundation
1. Initialize monorepo with npm workspaces
2. Set up TypeScript config (root + per-app)
3. Initialize each app with minimal structure
4. Set up MongoDB connection with Mongoose
5. Create health check endpoints
6. Configure centralized logging (pino/winston)
7. Set up error handling middleware
8. Verify all services start and communicate

### PHASE 2 – Product Registration
- CRUD API for products with domain allowlisting
- SSRF protection: URL parsing, DNS checks, redirect validation
- Block: localhost, private IPs, cloud metadata, file:// URLs

### PHASE 3 – Self-Learning Product Explorer
- Playwright isolated browser contexts per product
- Landing page inspection (title, meta, headings, nav, links, buttons, forms)
- Intelligent page discovery with relevance scoring
- Workflow identification (not blind crawling)
- Gemini analysis → structured product intelligence
- Persist results with evidence references
- Frontend: exploration progress, discovered pages, features, workflows

### PHASE 4 – Product Intelligence Engine
- Structured layer: overview, feature registry, page registry, workflow registry
- Evidence-based retrieval with confidence scores
- Versioned knowledge snapshots per demo

### PHASE 5 – Autonomous Demonstration Planner
- Goal-driven planner (not fixed scripts)
- Input: natural language → intent → features → workflows → plan
- Structured steps with verification conditions
- Replanning on topic change

### PHASE 6 – Controlled Browser Agent
- Validated tools only: getCurrentPage, inspectVisiblePage, findElement, navigateToPage, clickElement, scrollPage, captureScreenshot, verifyAction, getBrowserStatus
- No arbitrary browser.evaluate()
- Action result structure with verification
- Read-only exploration priority for hackathon

### PHASE 7 – Conversational AI Agent
- Gemini + LiveKit Agents
- Personality: Professional, Friendly, Confident, Curious, Transparent, Helpful
- Conversation memory, browser context, demo plan, interest tracking
- Uncertainty detection → human handoff

### PHASE 8 – Real-Time Video/Voice
- Unique LiveKit room per demo
- Secure token generation on backend
- AI agent as LiveKit participant
- Screen sharing: browser worker display → LiveKit video track
- Text-chat fallback

### PHASE 9 – Intelligent Human Handoff
- Classification: ANSWERABLE / CLARIFICATION_REQUIRED / HUMAN_REQUIRED / UNKNOWN
- Handoff context packet with evidence
- Specialist matching by expertise/availability
- LiveKit token + invite to same room
- States: REQUESTED → ASSIGNED → NOTIFIED → ACCEPTED → JOINED → COMPLETED

### PHASE 10 – Prospect Adaptation Engine
- Interest profile: topics, revisited features, questions, confusion signals
- Dynamic replanning at each step
- "Explore further or continue?" prompts

### PHASE 11 – Demo Analytics
- Event store: DEMO_STARTED, PAGE_VISITED, FEATURE_DEMONSTRATED, QUESTION_ASKED, HANDOFF_REQUESTED, etc.
- Post-demo report with traceable events
- Distinguish observed vs AI-generated

### PHASE 12 – Security & Reliability
- JWT auth, role-based access, room-level control
- Domain allowlisting, SSRF protection, isolated contexts
- AI security: treat web content as untrusted, validate all tool inputs
- Deterministic fallback mode (explicit DEMO MODE label)

### PHASE 13 – Frontend Experience
- Dashboard, Products, Explore, Demos, Team, Analytics, Settings
- Live demo room: product screen, agent status, participants, transcript, handoff status
- Loading/error/empty/success states

### PHASE 14 – End-to-End Validation
- Test product: Dashboard, Customers, Campaigns, Reports, Settings
- 12 automated tests + full scenario
- Failure scenario testing

## Commands Reference
```bash
# Development
npm run dev                    # All services
npm run dev:frontend           # Frontend only
npm run dev:api                # API only
npm run dev:agent              # Agent worker only
npm run dev:browser            # Browser worker only

# Quality
npm run build                  # Build all
npm run typecheck              # TypeScript check
npm run lint                   # ESLint
npm run test                   # Tests

# Database
npm run db:migrate             # Run migrations
npm run db:seed                # Seed test data
```

## Key Constraints
- **One phase at a time** – complete, test, document, report before next
- **No silent failures** – every operation verified
- **Evidence-based** – trace claims to source
- **Isolation** – separate processes for agent/browser workers
- **Config-driven** – model IDs via env vars
- **TypeScript everywhere** – shared types prevent drift
- **No hardcoded secrets** – use .env.example
- **Explicit DEMO MODE** – never pretend simulated = real