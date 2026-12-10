import crypto from 'crypto';
import { db } from './db.ts';
import { geminiJson, isGeminiAvailable } from './gemini.ts';
import { sendMail } from './email.ts';

export interface ReportContent {
  features_shown: string[];
  customer_needs: string[];
  requirements: string[];
  sentiment: { topic: string; sentiment: string }[];
  business_analysis: string;
  handoffs: string[];
  open_questions: string[];
  demo_mode?: boolean;
}

function buildFallbackReport(events: any[], participants: any[], invitations: any[], features: any[]): ReportContent {
  const questions = events
    .filter((e) => e.type === 'QUESTION_ASKED')
    .map((e) => {
      try {
        return JSON.parse(e.payload_json || '{}').question;
      } catch {
        return null;
      }
    })
    .filter(Boolean) as string[];

  const handoffEvents = events.filter((e) => e.type === 'HANDOFF_REQUESTED' || e.type === 'INVITE_ACCEPTED');
  const actions = events.filter((e) => e.type === 'ACTION_DONE' || e.type === 'PAGE_VISITED');

  const featuresShown = features.slice(0, 5).map((f: any) => f.name);
  if (actions.length > 0 && featuresShown.length === 0) {
    featuresShown.push('Live product walkthrough');
  }

  return {
    features_shown: featuresShown,
    customer_needs: questions.length > 0 ? questions : ['General product overview'],
    requirements: questions.filter((q) => /need|require|support|integrat|custom|setup/i.test(q)),
    sentiment: [
      { topic: 'Product Walkthrough', sentiment: actions.length > 0 ? 'positive' : 'neutral' },
      { topic: 'Pricing & Commercials', sentiment: handoffEvents.length > 0 ? 'curious' : 'neutral' },
    ],
    business_analysis: `Meeting completed with ${participants.length} participant record(s), ${questions.length} prospect question(s), and ${invitations.length} teammate invitation(s). Follow up on any open questions or handoff requests.`,
    handoffs: handoffEvents.map((e) => `${e.type} at ${e.ts}`),
    open_questions: questions.filter((q) => /price|cost|custom|enterprise|quote|discount/i.test(q)),
    demo_mode: true,
  };
}

export async function generateAndSendReport(meetingId: string): Promise<{ reportId: string; report: ReportContent }> {
  const meeting = db().prepare('SELECT * FROM meetings WHERE id = ?').get(meetingId) as any;
  const events = db().prepare('SELECT * FROM events WHERE meeting_id = ? ORDER BY ts ASC').all(meetingId) as any[];
  const participants = db()
    .prepare(
      'SELECT p.*, u.name AS user_name, u.email AS user_email FROM participants p LEFT JOIN users u ON p.user_id = u.id WHERE p.meeting_id = ?'
    )
    .all(meetingId) as any[];
  const invitations = db().prepare('SELECT * FROM invitations WHERE meeting_id = ?').all(meetingId) as any[];

  const request = meeting?.request_id
    ? (db().prepare('SELECT * FROM requests WHERE id = ?').get(meeting.request_id) as any)
    : null;
  const features = request?.agent_id
    ? (db().prepare('SELECT name, description FROM features WHERE agent_id = ?').all(request.agent_id) as any[])
    : [];

  let reportContent: ReportContent;
  if (isGeminiAvailable()) {
    const eventSummary = events.map((e) => `${e.ts} ${e.type}: ${e.payload_json || ''}`).join('\n');
    const prompt = `Generate a post-demo meeting report JSON matching exact keys:
{
  "features_shown": ["string"],
  "customer_needs": ["string"],
  "requirements": ["string"],
  "sentiment": [{"topic": "string", "sentiment": "positive|neutral|concerned|curious"}],
  "business_analysis": "string (opportunities, gaps, next steps)",
  "handoffs": ["string"],
  "open_questions": ["string"]
}
Known features: ${features.map((f) => f.name).join(', ')}
Participants: ${participants.map((p) => p.kind).join(', ')}
Events:
${eventSummary.slice(0, 6000)}`;

    try {
      const parsed = await geminiJson(prompt);
      reportContent = {
        features_shown: Array.isArray(parsed.features_shown) ? parsed.features_shown : [],
        customer_needs: Array.isArray(parsed.customer_needs) ? parsed.customer_needs : [],
        requirements: Array.isArray(parsed.requirements) ? parsed.requirements : [],
        sentiment: Array.isArray(parsed.sentiment) ? parsed.sentiment : [],
        business_analysis: typeof parsed.business_analysis === 'string' ? parsed.business_analysis : '',
        handoffs: Array.isArray(parsed.handoffs) ? parsed.handoffs : [],
        open_questions: Array.isArray(parsed.open_questions) ? parsed.open_questions : [],
      };
    } catch {
      reportContent = buildFallbackReport(events, participants, invitations, features);
    }
  } else {
    reportContent = buildFallbackReport(events, participants, invitations, features);
  }

  const reportId = crypto.randomUUID();
  db()
    .prepare('INSERT INTO reports (id, meeting_id, content_json) VALUES (?, ?, ?)')
    .run(reportId, meetingId, JSON.stringify(reportContent));

  // Email report to prospect and accepted teammate
  const summaryText = [
    `MetaMate Demo Summary`,
    ``,
    `Features Shown: ${reportContent.features_shown.join(', ') || 'None'}`,
    `Customer Needs: ${reportContent.customer_needs.join('; ') || 'None'}`,
    `Requirements: ${reportContent.requirements.join('; ') || 'None'}`,
    `Business Analysis: ${reportContent.business_analysis}`,
    `Open Questions: ${reportContent.open_questions.join('; ') || 'None'}`,
  ].join('\n');

  if (request?.prospect_email) {
    await sendMail({
      to: request.prospect_email,
      subject: 'Your MetaMate Demo Summary',
      text: `Hi ${request.prospect_name},\n\nThank you for joining the MetaMate demo.\n\n${summaryText}`,
    });
  }

  const humanParticipants = participants.filter((p) => p.kind === 'HUMAN' && p.user_email);
  for (const hp of humanParticipants) {
    await sendMail({
      to: hp.user_email,
      subject: `MetaMate Call Report (${request?.prospect_name ?? meeting.room_id})`,
      text: summaryText,
    });
  }

  return { reportId, report: reportContent };
}
