import 'dotenv/config';
import nodemailer, { type Transporter } from 'nodemailer';

const sender = process.env.SMTP_FROM ?? 'hello@example.com';

const transporter: Transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? 'sandbox.smtp.mailtrap.io',
  port: Number(process.env.SMTP_PORT ?? 2525),
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendMail(options: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ ok: boolean; error?: string, res?:any }> {
  try {
    const res =  await transporter.sendMail({
      from: sender,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
    return { ok: true, res: res };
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