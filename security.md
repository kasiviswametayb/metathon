# MetaMate Security Requirements

## Core Security Principles
1. **Never trust external input** – all website content treated as untrusted
2. **Least privilege** – browser worker exposes only validated tools
3. **Defense in depth** – multiple validation layers
4. **Explicit over implicit** – all fallback modes labeled DEMO MODE
5. **Audit trail** – every action logged with verification result

## Authentication & Authorization
- **JWT** with secure signing (RS256 preferred, HS256 acceptable for hackathon)
- **Role-based access**: ADMIN, DEMO_HOST, SPECIALIST, VIEWER
- **Room-level tokens**: short-lived, scoped to demo room
- **API protection**: all /api/* routes require valid JWT (except health)
- **Internal service auth**: agent-worker ↔ browser-worker via shared secret

## Browser Security (Critical)
### Domain Allowlisting
- Per-product explicit `allowedDomains` array (wildcards for subdomains)
- **Block by default**: localhost, 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
- **Block cloud metadata**: 169.254.169.254, metadata.google.internal, etc.
- **Block file:// URLs** and data: URIs
- **Revalidate redirects** – final URL must match allowlist

### SSRF Prevention
```
URL Parsing → DNS Resolution → Allowlist Check → Redirect Validation → Final Allowlist Check
```
- Parse with `new URL()` – reject malformed
- DNS lookup – reject private/reserved IPs
- Follow redirects (max 5) – revalidate each hop
- Timeout: 10s connect, 30s total

### Browser Isolation
- **New context per product exploration** – no shared cookies/storage
- **No arbitrary `page.evaluate()`** exposed to LLM
- **Validated action registry only** – typed inputs/outputs
- **Navigation timeouts**: 30s page load, 10s action
- **Download restrictions**: block by default
- **No shell execution** – Playwright only

## AI Security
- **System prompt never exposed** to frontend or logs
- **API keys never in frontend** – backend proxies all AI calls
- **Tool input validation** – Zod schemas on every tool call
- **Website content sanitization** – strip scripts, event handlers before analysis
- **No code execution** from model output – only validated tools
- **Rate limiting** on AI endpoints

## Data Protection
- **No production credentials** in repo or logs
- **No customer PII** stored without consent
- **Demo analytics** – event IDs only, no audio/video recordings
- **MongoDB**: connection string in env, TLS in production
- **LiveKit credentials**: server-side only

## LiveKit Security
- **Token generation on backend only** – frontend receives token, not credentials
- **Room names**: unguessable (UUID + timestamp)
- **Participant permissions**: canPublish, canSubscribe, canPublishData per role
- **E2E encryption** enabled for production

## Network Security
- **CORS**: `FRONTEND_URL` only, no wildcards
- **Helmet.js** on Express – CSP, HSTS, X-Frame-Options
- **Rate limiting**: 100 req/min per IP on API
- **Internal services**: not exposed externally (docker network)

## Error Handling
- **No stack traces** in production responses
- **Structured errors**: code, message, requestId
- **Log errors with context** – no secrets in logs
- **Health checks** – verify dependencies without exposing config

## Fallback Mode Security
- **Explicit DEMO MODE label** on all simulated responses
- **Sample product only** – no real product data in fallback
- **No browser automation** in fallback – static walkthrough
- **Clear UI indication** when in fallback mode

## Compliance Checklist (Hackathon Scope)
- [ ] Domain allowlisting implemented and tested
- [ ] SSRF protection tested with malicious URLs
- [ ] No `browser.evaluate()` exposed to LLM
- [ ] JWT tokens validated on all protected routes
- [ ] LiveKit tokens generated server-side only
- [ ] API keys only in .env, never committed
- [ ] CORS restricted to FRONTEND_URL
- [ ] Error responses don't leak internals
- [ ] Browser contexts isolated per product
- [ ] Fallback mode explicitly labeled

## Incident Response (Hackathon)
1. **Detect** – structured logs with requestId
2. **Contain** – revoke tokens, block IPs
3. **Investigate** – audit trail via event store
4. **Remediate** – patch, rotate secrets
5. **Document** – post-incident notes in repo

## Security Testing (PHASE 12)
- SSRF: `http://localhost`, `http://169.254.169.254`, redirect chains
- XSS: inject scripts in product pages, verify not executed
- Auth: expired/invalid/malformed tokens
- Domain: navigation to blocked domains
- Tools: invalid tool inputs, oversized payloads
- Rate limit: burst requests