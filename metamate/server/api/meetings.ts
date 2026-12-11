import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { db } from '../lib/db.ts';
import { requireRole } from '../lib/auth.ts';
import { sendMail, inviteUrl as buildInviteUrl } from '../lib/email.ts';
import { logEvent } from '../lib/events.ts';
import { validateProductUrlAsync, WalkthroughStepSchema } from '../lib/validate.ts';
import { geminiAction, isGeminiAvailable } from '../lib/gemini.ts';
import {
  buildPrompt,
  demoFallbackAnswer,
  isOutOfScope,
  narrateWalkthroughStep,
  navigationActionForQuestion,
  parseNavigationMap,
  planWalkthrough,
  type ChatTurn,
} from '../lib/agent.ts';
import { navigateToPage, clickElement, scrollPage, zoomPage, getLivePageContext, waitForMeetingSession } from '../lib/browser.ts';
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
  const invites: { id: string; userId: string }[] = [];

  for (const u of roster) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const id = crypto.randomUUID();
    db()
      .prepare('INSERT INTO invitations (id, meeting_id, user_id, token, status, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, meeting.id, u.id, token, 'sent', expiresAt);

    const isOwner = assignedOwner && assignedOwner.id === u.id;
    await sendMail({
      to: u.email,
      subject: `MetaMate ${isOwner ? 'Booking Assigned' : 'Handoff'}: ${request?.prospect_name ?? 'Prospect'} needs a teammate`,
      text: `Prospect: ${request?.prospect_name ?? 'Prospect'}\nReason: ${reason}\nCalendar status: ${u.calendar_status ?? 'available'}${isOwner ? ' (Assigned Owner)' : ''}\n\nAccept & join (valid 10 minutes): ${buildInviteUrl(token)}`,
    });

    logEvent(meeting.id, 'INVITE_SENT', { userId: u.id, role: u.role, assignedOwner: isOwner });
    invites.push({ id, userId: u.id });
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
  const jitsiUrl = `https://meet.jit.si/${jitsiRoom}`;

  const chatMessages = getRecentChat(meeting.id).uiMessages;

  // Prospect view: strictly limited fields only
  if (!req.user) {
    return res.json({
      ok: true,
      data: {
        status: meeting.status,
        agentDisplayName: agent?.name ?? 'MetaMate Agent',
        jitsiUrl,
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
      features,
      knowledge: source ? { origin: source.origin, status: source.status, text: source.text } : null,
      participants,
      assignedOwner,
      jitsiUrl,
      chatMessages,
    },
  });
});

async function executeBrowserTool(
  roomId: string,
  meetingId: string,
  act: { tool: string; args?: Record<string, any> },
  productUrl: string | null,
  agentId?: string
): Promise<any> {
  if (act.tool === 'navigateToPage') {
    const targetUrl = String(act.args?.url || productUrl || '');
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
    const r = await clickElement(roomId, selector, productUrl, agentId);
    if (r.ok) {
      logEvent(meetingId, 'ACTION_DONE', { tool: 'clickElement', target: selector, url: (r as any).url });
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
  const { steps, demoMode } = await planWalkthrough(features, knowledgeText, productUrl, livePage);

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
  const parsed = z.object({ step: WalkthroughStepSchema }).safeParse(req.body);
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

  const { agent, source, features } = getMeetingContext(meeting);
  const knowledgeText = source?.text ?? '';
  const productUrl = source?.origin ?? null;
  const { step } = parsed.data;

  if (productUrl) {
    await startLiveRoom(roomId, productUrl, agent?.id);
  }
  await waitForMeetingSession(roomId, productUrl, agent?.id);
  let result = await executeBrowserTool(roomId, meeting.id, step, productUrl, agent?.id);

  // If clickElement failed, recover via matching URL in Navigation Map
  if (!result.ok && step.tool === 'clickElement') {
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

  let reply = '';
  let demoMode = false;
  if (!result.ok) {
    logEvent(meeting.id, 'ACTION_FAILED', { tool: step.tool, error: result.error });
    reply = `I couldn't open that section (${result.error ?? 'the page did not change'}). I'll continue with the next part of the tour.`;
  } else {
    const narration = await narrateWalkthroughStep(step.goal, actionOk, livePage, features, knowledgeText);
    reply = narration.reply;
    demoMode = narration.demoMode;
  }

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
  const body = z.object({ question: z.string().min(1) }).safeParse(req.body);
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
  logEvent(meeting.id, 'QUESTION_ASKED', { question });

  const { agent, source, features } = getMeetingContext(meeting);
  const knowledgeText = source?.text ?? '';
  const productUrl = source?.origin ?? null;
  const chatHistory = getRecentChat(meeting.id).turns;

  let action: any;
  let demoMode = false;
  let livePage = await getLivePageContext(roomId, productUrl, agent?.id);

  if (isOutOfScope(question)) {
    action = {
      tool: 'handoff',
      args: {},
      reply: 'Let me bring in a teammate to answer that for you.',
    };
  } else if (isGeminiAvailable()) {
    try {
      const prompt = buildPrompt(question, features, knowledgeText, productUrl, livePage, chatHistory);
      action = await geminiAction(prompt);
    } catch {
      demoMode = true;
      action = demoFallbackAnswer(question, features, knowledgeText, productUrl, livePage);
    }
  } else {
    demoMode = true;
    action = demoFallbackAnswer(question, features, knowledgeText, productUrl, livePage);
  }

  if (!isOutOfScope(question) && (action.tool === 'say' || action.tool === 'handoff')) {
    const shown = navigationActionForQuestion(question, knowledgeText, productUrl, livePage);
    if (shown) action = shown;
  }

  if (action.tool === 'handoff') {
    logEvent(meeting.id, 'HANDOFF_REQUESTED', { question });
    const handoffRes = await sendHandoffInvites(meeting, question);
    return res.json({
      ok: true,
      data: {
        tool: 'handoff',
        args: {},
        reply: action.reply || 'Let me bring in a teammate.',
        handoff: true,
        assignedOwner: handoffRes.assignedOwner,
        demoMode,
      },
    });
  }

  let result = await executeBrowserTool(roomId, meeting.id, action, productUrl, agent?.id);

  // Automatic Navigation Map recovery if clickElement fails
  if (!result.ok && action.tool === 'clickElement') {
    const queryWords = `${String(action.args?.selector || '')} ${question}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2);
    const navMatch = parseNavigationMap(knowledgeText).find((n) =>
      queryWords.some((w) => `${n.text} ${n.url}`.toLowerCase().includes(w))
    );
    if (navMatch) {
      const retryAction = { tool: 'navigateToPage', args: { url: navMatch.url }, reply: action.reply };
      const retryRes = await executeBrowserTool(roomId, meeting.id, retryAction, productUrl, agent?.id);
      if (retryRes.ok) {
        result = retryRes;
        action = retryAction;
      }
    }
  }

  // 2-step verification loop: if browser navigated/clicked/scrolled, let Gemini verify the new page & explain
  if (
    result.ok &&
    (action.tool === 'navigateToPage' || action.tool === 'clickElement' || action.tool === 'scrollPage') &&
    isGeminiAvailable() &&
    !demoMode
  ) {
    try {
      livePage = await getLivePageContext(roomId, productUrl, agent?.id);
      const followUpPrompt = buildPrompt(
        question,
        features,
        knowledgeText,
        productUrl,
        livePage,
        chatHistory,
        `${action.tool} succeeded (now on ${livePage?.url ?? 'updated page'}; headings: ${livePage?.headings?.join(', ') || 'none'}).`
      );
      const nextAction = await geminiAction(followUpPrompt);
      if (nextAction.tool === 'say' || nextAction.tool === 'scrollPage' || nextAction.tool === 'clickElement') {
        if (nextAction.tool !== 'say') {
          await executeBrowserTool(roomId, meeting.id, nextAction, productUrl, agent?.id);
        }
        action = nextAction;
      }
    } catch {
      // Keep the first action's reply if follow-up fails
    }
  }

  if (!result.ok) {
    logEvent(meeting.id, 'ACTION_FAILED', { tool: action.tool, error: result.error });
  } else {
    logEvent(meeting.id, 'ANSWERED', { tool: action.tool, reply: action.reply, demoMode });
  }

  res.json({
    ok: true,
    data: {
      tool: action.tool,
      args: action.args ?? {},
      reply: result.ok ? action.reply : `I couldn't complete that action (${result.error ?? 'error'}), but here is what I know: ${action.reply}`,
      result,
      demoMode,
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

// POST /api/meetings/:roomId/end - SALES/ADMIN ends meeting, generates & emails report
router.post('/:roomId/end', requireRole('ADMIN', 'SALES'), async (req: any, res) => {
  const { roomId } = req.params;
  const meeting = db().prepare('SELECT * FROM meetings WHERE room_id = ?').get(roomId) as any;
  if (!meeting) {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'Meeting not found' } });
  }

  const now = new Date().toISOString();
  const tx = db().transaction(() => {
    db().prepare("UPDATE meetings SET status = 'ended', ended_at = ? WHERE id = ?").run(now, meeting.id);
    if (meeting.request_id) {
      db().prepare("UPDATE requests SET status = 'ended' WHERE id = ?").run(meeting.request_id);
    }
    db().prepare('UPDATE participants SET left_at = ? WHERE meeting_id = ? AND left_at IS NULL').run(now, meeting.id);
    logEvent(meeting.id, 'MEETING_ENDED', { endedBy: req.user.id });
  });
  tx();

  await stopLiveRoom(roomId);
  const { reportId, report } = await generateAndSendReport(meeting.id);

  res.json({
    ok: true,
    data: {
      meetingId: meeting.id,
      status: 'ended',
      reportId,
      report,
      demoMode: !!report.demo_mode,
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
