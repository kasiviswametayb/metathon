import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';
import { sendMail, inviteUrl as buildInviteUrl } from '../lib/email.ts';
import { logEvent } from '../lib/events.ts';
import { validateProductUrlAsync, WalkthroughStepSchema, ActionSchema } from '../lib/validate.ts';
import { completeJson, isLanguageModelAvailable } from '../lib/gemini.ts';
import {
  buildActPrompt,
  allowsShopEaseCheckout,
  captionForPage,
  demoFallbackAnswer,
  isOutOfScope,
  isPaymentText,
  isShopEaseHost,
  matchShowPage,
  matchWorkflow,
  nextTaskAction,
  shopEasePlaybook,
  parseNavigationMap,
  planWalkthrough,
  productDisplayName,
  scrubSecret,
  type ChatTurn,
  type StoredPage,
  type StoredWorkflow,
} from '../lib/agent.ts';
import {
  navigateToPage,
  clickElement,
  scrollPage,
  zoomPage,
  typeIntoField,
  loginIfFormVisible,
  getAgentDemoCredentials,
  getLivePageContext,
  waitForMeetingSession,
} from '../lib/browser.ts';
import { listKbPages, listKbWorkflows } from '../lib/knowledge.ts';
import { getLatestScreenshot, refreshScreenshotNow, startLiveRoom, stopLiveRoom } from '../lib/live.ts';
import { generateAndSendReport } from '../lib/report.ts';

const router = Router();

function getMeetingContext(meeting: any) {
  const request = meeting.request_id
    ? (db().prepare('SELECT * FROM requests WHERE id = ?').get(meeting.request_id) as any)
    : null;
  const agent = request?.agent_id
    ? (db().prepare('SELECT * FROM agents WHERE id = ?').get(request.agent_id) as any)
    : null;
  const source = agent
    ? (db()
        .prepare("SELECT * FROM knowledge_sources WHERE agent_id = ? ORDER BY created_at DESC LIMIT 1")
        .get(agent.id) as any)
    : null;
  const features = agent
    ? (db().prepare('SELECT id, name, description FROM features WHERE agent_id = ?').all(agent.id) as any[])
    : [];
  return { request, agent, source, features };
}

function getRecentChat(meetingId: string) {
  const rows = db()
    .prepare("SELECT id, type, payload_json FROM events WHERE meeting_id = ? AND type IN ('QUESTION_ASKED','ANSWERED','HANDOFF_REQUESTED') ORDER BY ts ASC LIMIT 30")
    .all(meetingId) as { id: string; type: string; payload_json: string | null }[];

  const uiMessages: { id: string; sender: 'prospect' | 'agent' | 'system'; text: string; tool?: string }[] = [];
  const turns: ChatTurn[] = [];

  for (const r of rows) {
    try {
      const p = JSON.parse(r.payload_json || '{}');
      if (r.type === 'QUESTION_ASKED' && p.question) {
        uiMessages.push({ id: r.id, sender: 'prospect', text: p.question });
        turns.push({ role: 'prospect', text: p.question });
      } else if (r.type === 'ANSWERED' && p.reply) {
        uiMessages.push({ id: r.id, sender: 'agent', text: p.reply, tool: p.tool });
        turns.push({ role: 'agent', text: p.reply });
      } else if (r.type === 'HANDOFF_REQUESTED') {
        uiMessages.push({ id: r.id, sender: 'system', text: 'A teammate has been invited to join this room.' });
      }
    } catch {}
  }

  return { uiMessages, turns: turns.slice(-6) };
}

async function sendHandoffInvites(meeting: any, reason: string) {
  // Check if an invite was already accepted
  const alreadyAccepted = db()
    .prepare("SELECT id FROM invitations WHERE meeting_id = ? AND status = 'accepted'")
    .get(meeting.id);
  if (alreadyAccepted) {
    return { invites: [], alreadyAccepted: true, assignedOwner: null };
  }

  // Prefer SALES users first, fall back to ADMIN if no SALES exist
  let candidates = db().prepare("SELECT id, name, email, role, calendar_status FROM users WHERE role = 'SALES'").all() as any[];
  if (candidates.length === 0) {
    candidates = db().prepare("SELECT id, name, email, role, calendar_status FROM users WHERE role IN ('SALES','ADMIN')").all() as any[];
  }

  // Calendar & active-call availability check
  const availableCandidates = candidates.filter((u) => {
    if (u.calendar_status === 'busy') return false;
    const inOtherCall = db()
      .prepare(
        `SELECT p.id FROM participants p
         JOIN meetings m ON p.meeting_id = m.id
         WHERE p.user_id = ? AND p.left_at IS NULL AND m.status IN ('live','handoff') AND m.id != ?`
      )
      .get(u.id, meeting.id);
    return !inOtherCall;
  });

  const roster = availableCandidates.length > 0 ? availableCandidates : candidates;
  const assignedOwner = availableCandidates[0] ?? roster[0] ?? null;

  logEvent(meeting.id, 'CALENDAR_CHECKED', {
    totalCandidates: candidates.length,
    availableCount: availableCandidates.length,
    assignedOwner: assignedOwner ? { id: assignedOwner.id, name: assignedOwner.name, status: assignedOwner.calendar_status } : null,
  });

  if (assignedOwner) {
    db().prepare('UPDATE meetings SET owner_user_id = ? WHERE id = ?').run(assignedOwner.id, meeting.id);
    logEvent(meeting.id, 'OWNER_ASSIGNED', { userId: assignedOwner.id, name: assignedOwner.name, role: assignedOwner.role });
  }

  const { request } = getMeetingContext(meeting);
  const invites: { id: string; userId: string; email: string; inviteUrl: string }[] = [];

  for (const u of roster) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const id = crypto.randomUUID();
    const link = buildInviteUrl(token);
    db()
      .prepare('INSERT INTO invitations (id, meeting_id, user_id, token, status, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, meeting.id, u.id, token, 'sent', expiresAt);

    const isOwner = assignedOwner && assignedOwner.id === u.id;
    await sendMail({
      to: u.email,
      subject: `MetaMate ${isOwner ? 'Booking Assigned' : 'Handoff'}: ${request?.prospect_name ?? 'Prospect'} needs a teammate`,
      text: `Prospect: ${request?.prospect_name ?? 'Prospect'}\nReason: ${reason}\nCalendar status: ${u.calendar_status ?? 'available'}${isOwner ? ' (Assigned Owner)' : ''}\n\nAccept & join (valid 10 minutes): ${link}`,
    });

    logEvent(meeting.id, 'INVITE_SENT', { userId: u.id, role: u.role, assignedOwner: isOwner });
    invites.push({ id, userId: u.id, email: u.email, inviteUrl: link });
  }

  db().prepare("UPDATE meetings SET status = 'handoff' WHERE id = ? AND status != 'ended'").run(meeting.id);
  return {
    invites,
    alreadyAccepted: false,
    assignedOwner: assignedOwner
      ? { id: assignedOwner.id, name: assignedOwner.name, email: assignedOwner.email, calendar_status: assignedOwner.calendar_status }
      : null,
  };
}

// GET /api/meetings - list meetings (team only)
router.get('/', requireRole('ADMIN', 'SALES', 'PRODUCT'), (_req, res) => {
  const rows = db()
    .prepare(
      `SELECT m.*, r.prospect_name, r.prospect_email, a.name AS agent_name
       FROM meetings m
       LEFT JOIN requests r ON m.request_id = r.id
       LEFT JOIN agents a ON r.agent_id = a.id
       ORDER BY COALESCE(m.started_at, r.created_at) DESC`
    )
    .all();
  res.json({ ok: true, data: rows });
});

// GET /api/meetings/:roomId - public prospect view OR authenticated team view
router.get('/:roomId', (req: any, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }

  if (meeting.status === 'ended' && !req.user) {
    return res.status(403).json({ ok: false, error: { code: 'ENDED', message: 'This meeting has ended' } });
  }

  const { request, agent, source, features } = getMeetingContext(meeting);

  // Transition scheduled -> live on first join and ensure CLIENT + AI participants exist
  if (meeting.status === 'scheduled') {
    const now = new Date().toISOString();
    const tx = db().transaction(() => {
      db().prepare("UPDATE meetings SET status = 'live', started_at = ? WHERE id = ? AND status = 'scheduled'").run(now, meeting.id);
      if (meeting.request_id) {
        db().prepare("UPDATE requests SET status = 'live' WHERE id = ?").run(meeting.request_id);
      }
      const clientRow = db()
        .prepare("SELECT id FROM participants WHERE meeting_id = ? AND kind = 'CLIENT'")
        .get(meeting.id);
      if (!clientRow) {
        db()
          .prepare('INSERT INTO participants (id, meeting_id, kind, user_id, joined_at) VALUES (?, ?, ?, ?, ?)')
          .run(crypto.randomUUID(), meeting.id, 'CLIENT', null, now);
      }
      const aiRow = db().prepare("SELECT id FROM participants WHERE meeting_id = ? AND kind = 'AI'").get(meeting.id);
      if (!aiRow) {
        db()
          .prepare('INSERT INTO participants (id, meeting_id, kind, user_id, joined_at) VALUES (?, ?, ?, ?, ?)')
          .run(crypto.randomUUID(), meeting.id, 'AI', null, now);
      }
      logEvent(meeting.id, 'MEETING_JOINED', { role: req.user ? req.user.role : 'PROSPECT' });
    });
    tx();
    meeting.status = 'live';
    meeting.started_at = now;
  }

  if (meeting.status === 'live' || meeting.status === 'handoff') {
    void startLiveRoom(roomId, source?.origin, agent?.id);
  }

  const jitsiRoom = `metamate-${roomId}`;
  const jitsiBase = (process.env.JITSI_BASE_URL?.trim() || 'https://meet.element.io').replace(/\/$/, '');
  const jitsiUrl = `${jitsiBase}/${jitsiRoom}`;

  const hasHumanParticipant = !!db()
    .prepare("SELECT id FROM participants WHERE meeting_id = ? AND kind = 'HUMAN' AND left_at IS NULL")
    .get(meeting.id);

  const chatMessages = getRecentChat(meeting.id).uiMessages;

  // Prospect view: strictly limited fields only
  if (!req.user) {
    return res.json({
      ok: true,
      data: {
        status: meeting.status,
        agentDisplayName: agent?.name ?? 'MetaMate Agent',
        productName: productDisplayName(agent?.name, agent?.product_name),
        jitsiUrl,
        hasHumanParticipant,
        chatMessages,
      },
    });
  }

  const participants = db()
    .prepare(
      'SELECT p.*, u.name AS user_name, u.role AS user_role FROM participants p LEFT JOIN users u ON p.user_id = u.id WHERE p.meeting_id = ? ORDER BY p.joined_at ASC'
    )
    .all(meeting.id);

  const assignedOwner = meeting.owner_user_id
    ? db().prepare('SELECT id, name, email, role, calendar_status FROM users WHERE id = ?').get(meeting.owner_user_id)
    : null;

  res.json({
    ok: true,
    data: {
      meeting,
      request,
      agent,
      agentDisplayName: agent?.name ?? 'MetaMate Agent',
      productName: productDisplayName(agent?.name, agent?.product_name),
      features,
      knowledge: source ? { origin: source.origin, status: source.status, text: source.text } : null,
      participants,
      assignedOwner,
      jitsiUrl,
      chatMessages,
    },
  });
});

function roleFromShopEaseUrl(url?: string | null): string {
  if (!url || !isShopEaseHost(url)) return '';
  if (url.includes('/admin')) return 'admin';
  if (url.includes('tab=cart')) return 'cart';
  if (url.includes('product=')) return 'product';
  if (url.includes('tab=catalog')) return 'catalog';
  return '';
}

function shopEaseClickAllowed(selector: string, productUrl: string | null): boolean {
  return isShopEaseHost(productUrl) && /place order|cash|\bcod\b/i.test(selector);
}

async function executeBrowserTool(
  roomId: string,
  meetingId: string,
  act: { tool: string; args?: Record<string, any> },
  productUrl: string | null,
  agentId?: string
): Promise<any> {
  if (act.tool === 'navigateToPage') {
    const targetUrl = String(act.args?.url || productUrl || '');
    if (isPaymentText(targetUrl)) return { ok: false, error: 'Payment pages are skipped' };
    const check = await validateProductUrlAsync(targetUrl);
    const allowedHost = productUrl ? new URL(productUrl).hostname.toLowerCase() : check.ok ? check.host : '';
    if (!check.ok || check.host !== allowedHost) {
      return { ok: false, error: 'Navigation outside product domain is blocked' };
    }
    const r = await navigateToPage(roomId, targetUrl, allowedHost, agentId);
    if (r.ok) {
      logEvent(meetingId, 'PAGE_VISITED', { url: (r as any).url ?? targetUrl });
      await refreshScreenshotNow(roomId);
    }
    return r;
  }
  if (act.tool === 'clickElement') {
    const selector = String(act.args?.selector || act.args?.text || '');
    if (isPaymentText(selector) && !shopEaseClickAllowed(selector, productUrl)) {
      return { ok: false, error: 'Payment controls are skipped' };
    }
    let r = await clickElement(roomId, selector, productUrl, agentId);
    if (!r.ok && isShopEaseHost(productUrl) && /create product/i.test(selector)) {
      r = await clickElement(roomId, 'Add Product', productUrl, agentId);
    }
    if (!r.ok && isShopEaseHost(productUrl) && /^add /i.test(selector)) {
      r = await clickElement(roomId, 'Add to bag', productUrl, agentId);
    }
    if (!r.ok && isShopEaseHost(productUrl) && /cash/i.test(selector)) {
      r = await clickElement(roomId, 'COD', productUrl, agentId);
    }
    if (r.ok) {
      logEvent(meetingId, 'ACTION_DONE', { tool: 'clickElement', target: selector, url: (r as any).url });
      await refreshScreenshotNow(roomId);
    }
    return r;
  }
  if (act.tool === 'typeIntoField') {
    const label = String(act.args?.label || act.args?.selector || '');
    if (isPaymentText(label)) return { ok: false, error: 'Payment fields are skipped' };
    let text = String(act.args?.text || '');
    const creds = getAgentDemoCredentials(agentId);
    if (/pass/i.test(label) && creds) text = creds.password;
    else if (/user|email/i.test(label) && creds && !text) text = creds.username;
    const r = await typeIntoField(roomId, label, text, productUrl, agentId);
    if (r.ok) {
      logEvent(meetingId, 'ACTION_DONE', { tool: 'typeIntoField', label });
      await refreshScreenshotNow(roomId);
    }
    return r;
  }
  if (act.tool === 'scrollPage') {
    const direction = act.args?.direction === 'up' ? 'up' : 'down';
    const amount = Number(act.args?.amount) || 500;
    const r = await scrollPage(roomId, direction, amount, productUrl);
    if (r.ok) {
      logEvent(meetingId, 'ACTION_DONE', { tool: 'scrollPage', direction, amount });
      await refreshScreenshotNow(roomId);
    }
    return r;
  }
  if (act.tool === 'zoomPage') {
    const level = Number(act.args?.level) || 1.2;
    const r = await zoomPage(roomId, level);
    if (r.ok) {
      logEvent(meetingId, 'ACTION_DONE', { tool: 'zoomPage', level: r.level });
      await refreshScreenshotNow(roomId);
    }
    return r;
  }
  return { ok: true };
}

function spoken(reply: string, agentId?: string) {
  return scrubSecret(reply, getAgentDemoCredentials(agentId)?.password);
}

// POST /api/meetings/:roomId/walkthrough/plan - generate a 3-5 step guided tour plan
router.post('/:roomId/walkthrough/plan', async (req, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  if (meeting.status === 'ended') {
    return res.status(403).json({ ok: false, error: { code: 'ENDED', message: 'Meeting has ended' } });
  }

  const { agent, source, features } = getMeetingContext(meeting);
  const knowledgeText = source?.text ?? '';
  const productUrl = source?.origin ?? null;

  if (productUrl) {
    await startLiveRoom(roomId, productUrl, agent?.id);
  }
  const livePage = await getLivePageContext(roomId, productUrl, agent?.id);
  const pages = agent ? listKbPages(agent.id) : [];
  const { steps, demoMode } = await planWalkthrough(features, knowledgeText, productUrl, livePage, pages);

  logEvent(meeting.id, 'QUESTION_ASKED', { question: 'Guided product walkthrough' });

  res.json({
    ok: true,
    data: {
      steps,
      demoMode,
    },
  });
});

// POST /api/meetings/:roomId/walkthrough/step - execute 1 tour step, refresh screenshot, narrate
router.post('/:roomId/walkthrough/step', async (req, res) => {
  const { roomId } = req.params;
  const parsed = z.object({
    step: WalkthroughStepSchema,
    question: z.string().optional(),
    alreadySaid: z.array(z.string().max(300)).max(12).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Valid walkthrough step required' } });
  }

  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  if (meeting.status === 'ended') {
    return res.status(403).json({ ok: false, error: { code: 'ENDED', message: 'Meeting has ended' } });
  }

  const { agent, source } = getMeetingContext(meeting);
  const knowledgeText = source?.text ?? '';
  const productUrl = source?.origin ?? null;
  const { step } = parsed.data;

  if (productUrl) {
    await startLiveRoom(roomId, productUrl, agent?.id);
  }
  await waitForMeetingSession(roomId, productUrl, agent?.id);
  let result = await executeBrowserTool(roomId, meeting.id, step, productUrl, agent?.id);

  // If clickElement failed, recover via matching URL in Navigation Map
  if (!result.ok && step.tool === 'clickElement' && !step.role) {
    const targetWords = String(step.args?.selector || step.goal)
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2);
    const navMatch = parseNavigationMap(knowledgeText).find((n) =>
      targetWords.some((w) => `${n.text} ${n.url}`.toLowerCase().includes(w))
    );
    if (navMatch) {
      result = await executeBrowserTool(
        roomId,
        meeting.id,
        { tool: 'navigateToPage', args: { url: navMatch.url } },
        productUrl,
        agent?.id
      );
    }
  }

  const livePage = await getLivePageContext(roomId, productUrl, agent?.id);
  await refreshScreenshotNow(roomId);
  let actionOk = !!result.ok;
  if (step.tool === 'navigateToPage') {
    actionOk = !!result.ok && !!livePage?.url;
  }
  if (!result.ok) {
    logEvent(meeting.id, 'ACTION_FAILED', { tool: step.tool, error: result.error });
  }

  const caption = await captionForPage({
    question: parsed.data.question,
    action: step.goal,
    role: step.role,
    alreadySaid: parsed.data.alreadySaid,
    narrate: step.narrate,
    ok: actionOk,
  });
  const reply = caption.reply;
  const demoMode = caption.demoMode;

  logEvent(meeting.id, 'ANSWERED', { tool: step.tool, reply, demoMode });

  res.json({
    ok: true,
    data: {
      tool: step.tool,
      reply,
      url: livePage?.url ?? (result as any).url ?? productUrl,
      title: livePage?.title ?? (result as any).title ?? '',
      result,
      demoMode,
    },
  });
});

// POST /api/meetings/:roomId/ask - prospect or team asks the AI demo agent
router.post('/:roomId/ask', async (req: any, res) => {
  const { roomId } = req.params;
  const body = z.object({
    question: z.string().min(1),
    prior: z.string().optional(),
  }).safeParse(req.body);
  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Question is required' } });
  }

  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  if (meeting.status === 'ended') {
    return res.status(403).json({ ok: false, error: { code: 'ENDED', message: 'Meeting has ended' } });
  }

  const question = body.data.question.trim();
  const prior = (body.data.prior || '').trim();
  if (!prior) logEvent(meeting.id, 'QUESTION_ASKED', { question });

  const { agent, source, features } = getMeetingContext(meeting);
  const knowledgeText = source?.text ?? '';
  const productUrl = source?.origin ?? null;
  const pages: StoredPage[] = agent ? listKbPages(agent.id) : [];
  const workflows: StoredWorkflow[] = agent ? listKbWorkflows(agent.id) : [];

  if (productUrl) await startLiveRoom(roomId, productUrl, agent?.id);
  if (agent) await loginIfFormVisible(roomId, agent.id);

  const playbook = !prior ? shopEasePlaybook(question, productUrl) : null;
  if (playbook?.say) {
    const reply = spoken(playbook.say, agent?.id);
    logEvent(meeting.id, 'ANSWERED', { tool: 'say', reply, demoMode: false });
    return res.json({ ok: true, data: { tool: 'say', reply, continue: false, demoMode: false } });
  }
  if (playbook?.steps?.length) {
    return res.json({ ok: true, data: { steps: playbook.steps, demoMode: false } });
  }

  if (!prior && isOutOfScope(question)) {
    logEvent(meeting.id, 'HANDOFF_REQUESTED', { question });
    const handoffRes = await sendHandoffInvites(meeting, question);
    return res.json({
      ok: true,
      data: {
        tool: 'handoff',
        args: {},
        reply: 'Let me bring in a teammate to answer that for you.',
        handoff: true,
        assignedOwner: handoffRes.assignedOwner,
        demoMode: false,
      },
    });
  }

  if (!prior && isPaymentText(question) && !(isShopEaseHost(productUrl) && allowsShopEaseCheckout(question))) {
    const reply = 'Checkout and payment stay outside this demo. I can show the product and the cart, and a teammate can cover payment.';
    logEvent(meeting.id, 'ANSWERED', { tool: 'say', reply, demoMode: false });
    return res.json({ ok: true, data: { tool: 'say', args: {}, reply, demoMode: false } });
  }

  const flow = !prior ? matchWorkflow(question, workflows) : null;
  const show = !prior ? matchShowPage(question, pages) : null;
  const allowedTools = new Set(['navigateToPage', 'clickElement', 'scrollPage', 'typeIntoField']);

  if (flow) {
    const steps = flow.steps
      .filter((step) => allowedTools.has(step.tool) && !isPaymentText(`${step.goal} ${JSON.stringify(step.args || {})}`))
      .slice(0, 8)
      .map((step) => ({ goal: step.goal || 'Show this page', tool: step.tool, args: step.args || {} }));
    return res.json({ ok: true, data: { steps, demoMode: false } });
  }

  if (show) {
    return res.json({
      ok: true,
      data: {
        steps: [{ goal: `Open ${show.title || 'this page'}`, tool: 'navigateToPage', args: { url: show.url } }],
        demoMode: false,
      },
    });
  }

  if (agent) await loginIfFormVisible(roomId, agent.id);
  const livePage = await getLivePageContext(roomId, productUrl, agent?.id);
  let action: { tool: string; args?: Record<string, any>; reply?: string };
  let demoMode = false;
  if (isLanguageModelAvailable()) {
    try {
      const raw = await completeJson(buildActPrompt(question, pages, workflows, livePage, prior));
      const parsed = ActionSchema.safeParse(raw);
      if (!parsed.success) throw new Error('Invalid action');
      action = parsed.data;
      if (action.tool === 'say') {
        const task = nextTaskAction(question, livePage, pages);
        if (task && !prior.includes(String(task.args?.selector || task.args?.url || '___'))) action = task;
      }
    } catch {
      demoMode = true;
      action = nextTaskAction(question, livePage, pages) || demoFallbackAnswer(question, features, knowledgeText, productUrl, livePage);
    }
  } else {
    demoMode = true;
    action = nextTaskAction(question, livePage, pages) || demoFallbackAnswer(question, features, knowledgeText, productUrl, livePage);
  }

  if (action.tool === 'handoff') {
    logEvent(meeting.id, 'HANDOFF_REQUESTED', { question });
    const handoffRes = await sendHandoffInvites(meeting, question);
    return res.json({
      ok: true,
      data: {
        tool: 'handoff',
        args: {},
        reply: spoken(action.reply || 'Let me bring in a teammate.', agent?.id),
        handoff: true,
        continue: false,
        assignedOwner: handoffRes.assignedOwner,
        demoMode,
      },
    });
  }

  if (action.tool === 'say') {
    const reply = spoken(action.reply || 'Here is what I can show on this product.', agent?.id);
    logEvent(meeting.id, 'ANSWERED', { tool: 'say', reply, demoMode });
    return res.json({ ok: true, data: { tool: 'say', reply, continue: false, demoMode } });
  }

  if (isPaymentText(JSON.stringify(action.args || {}))) {
    const reply = 'I am not opening checkout or payment.';
    logEvent(meeting.id, 'ANSWERED', { tool: 'say', reply, demoMode });
    return res.json({ ok: true, data: { tool: 'say', reply, continue: false, demoMode } });
  }

  const result = await executeBrowserTool(roomId, meeting.id, action, productUrl, agent?.id);
  const landed = await getLivePageContext(roomId, productUrl, agent?.id);
  const caption = await captionForPage({
    question,
    action: action.reply || action.tool,
    role: roleFromShopEaseUrl(landed?.url),
    alreadySaid: prior ? prior.split(';').map((part) => part.trim()).filter(Boolean) : [],
    ok: !!result.ok,
  });
  const reply = spoken(caption.reply, agent?.id);
  const nextPrior = [prior, `${action.tool} ${landed?.headings?.[0] || landed?.url || ''}`.trim()].filter(Boolean).join('; ').slice(0, 800);
  const stalled = !!landed?.url && landed.url === livePage?.url && action.tool === 'clickElement';
  const continueAct = !!result.ok && !stalled && nextPrior.split(';').length < 8;
  logEvent(meeting.id, result.ok ? 'ANSWERED' : 'ACTION_FAILED', { tool: action.tool, reply, error: result.ok ? undefined : result.error });
  res.json({
    ok: true,
    data: {
      tool: action.tool,
      reply,
      continue: continueAct,
      prior: nextPrior,
      demoMode: demoMode || caption.demoMode,
    },
  });
});

// POST /api/meetings/:roomId/handoff - SALES/ADMIN triggers teammate handoff
router.post('/:roomId/handoff', requireRole('ADMIN', 'SALES'), async (req: any, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  if (meeting.status === 'ended') {
    return res.status(400).json({ ok: false, error: { code: 'ENDED', message: 'Meeting already ended' } });
  }

  const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
    ? req.body.reason.trim()
    : 'Team member requested handoff';
  logEvent(meeting.id, 'HANDOFF_REQUESTED', { by: req.user.id, reason });
  const { invites, assignedOwner } = await sendHandoffInvites(meeting, reason);

  res.json({ ok: true, data: { status: 'handoff', invites, assignedOwner } });
});

// POST /api/meetings/:roomId/invite - SALES/ADMIN sends roster invites
router.post('/:roomId/invite', requireRole('ADMIN', 'SALES'), async (req: any, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  if (meeting.status === 'ended') {
    return res.status(400).json({ ok: false, error: { code: 'ENDED', message: 'Meeting already ended' } });
  }

  const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Teammate invited to live demo';
  const { invites } = await sendHandoffInvites(meeting, reason);
  res.json({ ok: true, data: { invites } });
});

async function finalizeMeeting(meeting: any, roomId: string, endedBy: string) {
  if (meeting.status === 'ended') {
    await stopLiveRoom(roomId);
    return null;
  }

  const now = new Date().toISOString();
  const tx = db().transaction(() => {
    db().prepare("UPDATE meetings SET status = 'ended', ended_at = ? WHERE id = ?").run(now, meeting.id);
    if (meeting.request_id) {
      db().prepare("UPDATE requests SET status = 'ended' WHERE id = ?").run(meeting.request_id);
    }
    db().prepare("UPDATE invitations SET status = 'closed' WHERE meeting_id = ? AND status = 'sent'").run(meeting.id);
    db().prepare('UPDATE participants SET left_at = ? WHERE meeting_id = ? AND left_at IS NULL').run(now, meeting.id);
    logEvent(meeting.id, 'MEETING_ENDED', { endedBy });
  });
  tx();

  await stopLiveRoom(roomId);
  return generateAndSendReport(meeting.id);
}

// POST /api/meetings/:roomId/leave - prospect leaves / ends the call
router.post('/:roomId/leave', async (req: any, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }

  await finalizeMeeting(meeting, roomId, req.user?.id ?? 'PROSPECT');
  res.json({ ok: true, data: { status: 'ended' } });
});

// POST /api/meetings/:roomId/end - SALES/ADMIN ends meeting, generates & emails report
router.post('/:roomId/end', requireRole('ADMIN', 'SALES'), async (req: any, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }

  const result = await finalizeMeeting(meeting, roomId, req.user.id);
  const reportId = result?.reportId ?? null;
  const report = result?.report ?? null;

  res.json({
    ok: true,
    data: {
      meetingId: meeting.id,
      status: 'ended',
      reportId,
      report,
      demoMode: !!report?.demo_mode,
    },
  });
});

// GET /api/meetings/:roomId/events - team only
router.get('/:roomId/events', requireRole('ADMIN', 'SALES', 'PRODUCT'), (req, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  const rows = db().prepare('SELECT * FROM events WHERE meeting_id = ? ORDER BY ts ASC').all(meeting.id);
  res.json({ ok: true, data: rows });
});

// GET /api/meetings/:roomId/participants - team only
router.get('/:roomId/participants', requireRole('ADMIN', 'SALES', 'PRODUCT'), (req, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }
  const rows = db()
    .prepare(
      'SELECT p.*, u.name AS user_name, u.role AS user_role FROM participants p LEFT JOIN users u ON p.user_id = u.id WHERE p.meeting_id = ? ORDER BY p.joined_at ASC'
    )
    .all(meeting.id);
  res.json({ ok: true, data: rows });
});

// GET /api/meetings/:roomId/screenshot - latest product view (PNG)
router.get('/:roomId/screenshot', (req, res) => {
  const { roomId } = req.params;
  const buf = getLatestScreenshot(roomId);
  if (!buf) {
    return res.status(204).end();
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
});

export default router;
