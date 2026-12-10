import nodemailer, { type Transporter } from 'nodemailer';
import fs from 'fs';
import path from 'path';

const LOG_DIR = path.join(process.cwd(), 'email-log');
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

let transporter: Transporter | null = null;

function getTransporter() {
  if (!transporter) {
    const host = process.env.SMTP_HOST ?? 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT ?? 587);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!user || !pass) return null;

    transporter = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
  }
  return transporter;
}

function logEmailToFile(options: { to: string; subject: string; text: string; html?: string }): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeTo = options.to.replace(/[^a-zA-Z0-9]/g, '_');
  const fileName = `${timestamp}_${safeTo}.eml`;
  const filePath = path.join(LOG_DIR, fileName);

  const eml = [
    `To: ${options.to}`,
    `Subject: ${options.subject}`,
    `From: ${process.env.SMTP_FROM ?? 'noreply@metamate.local'}`,
    `Date: ${new Date().toISOString()}`,
    `X-MetaMate-Logged: true`,
    ``,
    options.text,
    options.html ? `\n\n--HTML--\n${options.html}` : '',
  ].join('\n');

  fs.writeFileSync(filePath, eml, 'utf-8');
  console.log(`[EMAIL LOGGER] SMTP not configured. Email logged to: ${fileName}`);
  return filePath;
}

export async function sendMail(options: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ ok: boolean; simulated?: boolean; error?: string }> {
  const t = getTransporter();
  if (!t) {
    logEmailToFile(options);
    return { ok: true, simulated: true };
  }
  try {
    await t.sendMail({
      from: process.env.SMTP_FROM ?? 'noreply@metamate.local',
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
    return { ok: true };
  } catch (e: any) {
    console.log('[EMAIL ERROR]', e.message);
    return { ok: false, error: e.message };
  }
}

export function emailUrl(roomId: string) {
  const base = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  return `${base}/meet/${roomId}`;
}

export function inviteUrl(token: string) {
  const base = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  return `${base}/invite/${token}`;
}
