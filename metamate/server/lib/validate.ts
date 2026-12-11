import { z } from 'zod';
import dns from 'dns/promises';
import net from 'net';

export const AgentSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  status: z.string().default('idle'),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

export const KnowledgeSourceSchema = z.object({
  id: z.string().uuid(),
  agent_id: z.string().uuid(),
  type: z.enum(['url', 'pdf', 'excel']),
  origin: z.string().url(),
  status: z.string().default('scraping'),
  text: z.string().optional(),
  created_at: z.string().optional(),
});

export const FeatureSchema = z.object({
  id: z.string().uuid(),
  agent_id: z.string().uuid(),
  name: z.string(),
  description: z.string().optional(),
  created_at: z.string().optional(),
});

export const RequestSchema = z.object({
  id: z.string().uuid(),
  prospect_name: z.string().min(1),
  prospect_email: z.string().email(),
  agent_id: z.string().uuid(),
  preferred_time: z.string().optional(),
  status: z.string(),
  room_id: z.string().optional(),
  created_at: z.string().optional(),
});

export const MeetingSchema = z.object({
  id: z.string().uuid(),
  request_id: z.string().uuid().optional(),
  room_id: z.string(),
  status: z.enum(['scheduled', 'live', 'handoff', 'ended']),
  started_at: z.string().optional(),
  ended_at: z.string().optional(),
});

export const UserSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['ADMIN', 'SALES', 'PRODUCT']),
  created_at: z.string().optional(),
});

export const InvitationSchema = z.object({
  id: z.string().uuid(),
  meeting_id: z.string().uuid(),
  user_id: z.string().uuid(),
  token: z.string(),
  status: z.enum(['sent', 'accepted', 'declined', 'expired', 'closed']),
  sent_at: z.string().optional(),
  expires_at: z.string(),
  responded_at: z.string().optional(),
});

export const ParticipantSchema = z.object({
  id: z.string().uuid(),
  meeting_id: z.string().uuid(),
  kind: z.enum(['CLIENT', 'AI', 'HUMAN']),
  user_id: z.string().uuid().optional(),
  joined_at: z.string().optional(),
  left_at: z.string().optional(),
});

export const EventSchema = z.object({
  id: z.string().uuid(),
  meeting_id: z.string().uuid(),
  type: z.string(),
  payload_json: z.string().optional(),
  ts: z.string().optional(),
});

export const ReportSchema = z.object({
  id: z.string().uuid(),
  meeting_id: z.string().uuid(),
  content_json: z.string(),
  created_at: z.string().optional(),
});

export const EventTypeSchema = z.enum([
  'REQUEST_CREATED',
  'EMAIL_SENT',
  'MEETING_JOINED',
  'PAGE_VISITED',
  'ACTION_DONE',
  'ACTION_FAILED',
  'QUESTION_ASKED',
  'ANSWERED',
  'HANDOFF_REQUESTED',
  'MEETING_ENDED',
  'INVITE_SENT',
  'INVITE_ACCEPTED',
  'INVITE_EXPIRED',
]);

export const ActionSchema = z.object({
  tool: z.enum([
    'navigateToPage',
    'clickElement',
    'scrollPage',
    'zoomPage',
    'typeIntoField',
    'say',
    'handoff',
  ]),
  args: z.record(z.string(), z.any()).default({}),
  reply: z.string().default(''),
});

export const WalkthroughStepSchema = z.object({
  goal: z.string().min(1),
  tool: z.enum(['navigateToPage', 'clickElement', 'scrollPage', 'typeIntoField']),
  args: z.record(z.string(), z.any()).default({}),
  narrate: z.boolean().optional(),
  role: z.string().max(40).optional(),
});

export type Agent = z.infer<typeof AgentSchema>;
export type KnowledgeSource = z.infer<typeof KnowledgeSourceSchema>;
export type Feature = z.infer<typeof FeatureSchema>;
export type Request = z.infer<typeof RequestSchema>;
export type Meeting = z.infer<typeof MeetingSchema>;
export type User = z.infer<typeof UserSchema>;
export type Invitation = z.infer<typeof InvitationSchema>;
export type Participant = z.infer<typeof ParticipantSchema>;
export type Event = z.infer<typeof EventSchema>;
export type Report = z.infer<typeof ReportSchema>;
export type AgentAction = z.infer<typeof ActionSchema>;
export type WalkthroughStep = z.infer<typeof WalkthroughStepSchema>;

export const BLOCKED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '0.0.0.0',
  '169.254.169.254',
  'metadata.google.internal',
]);

export const PRIVATE_IP_RANGES: RegExp[] = [
  /^0\./,
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2[0-9]|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^::1$/,
  /^fe80:/i,
  /^fc00:/i,
  /^fd[0-9a-f]{2}:/i,
];

export function isPrivateIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean.startsWith('::ffff:')) {
    return isPrivateIp(clean.slice(7));
  }
  return PRIVATE_IP_RANGES.some((re) => re.test(clean));
}

export function validateProductUrl(url: string): { ok: true; host: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'Invalid URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// or https:// allowed' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (BLOCKED_HOSTS.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, error: 'Blocked hostname' };
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    return { ok: false, error: 'Private IP addresses blocked' };
  }

  for (const re of PRIVATE_IP_RANGES) {
    if (re.test(host)) {
      return { ok: false, error: 'Private IP addresses blocked' };
    }
  }

  return { ok: true, host };
}

export async function validateProductUrlAsync(url: string): Promise<{ ok: true; host: string } | { ok: false; error: string }> {
  const sync = validateProductUrl(url);
  if (!sync.ok) return sync;

  if (net.isIP(sync.host)) {
    return sync;
  }

  try {
    const records = await dns.lookup(sync.host, { all: true });
    if (records.length === 0) {
      return { ok: false, error: 'Could not resolve hostname' };
    }
    for (const r of records) {
      if (isPrivateIp(r.address)) {
        return { ok: false, error: 'Resolved IP address is private or blocked' };
      }
    }
  } catch {
    // Allow offline DEMO MODE fallback to handle unreachable DNS cleanly at scrape time,
    // while still blocking explicit localhost / private IPs synchronously above.
    return sync;
  }

  return sync;
}

export function isAllowedHost(url: string, productHost: string): boolean {
  const result = validateProductUrl(url);
  if (!result.ok) return false;
  return result.host === productHost;
}
