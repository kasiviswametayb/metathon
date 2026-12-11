import { Router } from 'express';
import z from 'zod';
import { sendMail } from '../lib/email.ts';

const router = Router();

router.post('/send', (req, res) => {
  const body = z.object({
    to: z.string().email(),
    subject: z.string(),
    text: z.string().optional(),
    html: z.string().optional()
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({ ok: false, error: { code: 'INVALID_INPUT', message: 'Valid email, subject, and text are required' } });
  }

  sendMail({ to: body.data.to, subject: body.data.subject, text: body.data.text ?? '', html: body.data.html }).then((result :any) => {
    if (result.ok) {
      res.json({ ok: true , result});
    } else {
      res.status(500).json({ ok: false, error: { code: 'MAIL_ERROR', message: result.error ?? 'Unknown mail error' } });
    }
  });
});

export default router;