import nodemailer from 'nodemailer';
import { env } from '../config/env';

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendMailResult {
  sent: boolean;
  provider: 'brevo' | 'resend' | 'smtp' | 'none';
  error?: string;
}

export function isMailConfigured(): boolean {
  return Boolean(
    env.BREVO_API_KEY ||
      env.RESEND_API_KEY ||
      (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS)
  );
}

function parseFromHeader(fromValue: string): { name: string; email: string } {
  const trimmed = (fromValue || '').trim();
  const match = trimmed.match(/^(.*)<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^"|"$/g, '') || 'DokonPro',
      email: match[2].trim(),
    };
  }
  return { name: 'DokonPro', email: trimmed };
}

export async function sendMail(options: SendMailOptions): Promise<SendMailResult> {
  // 1. Brevo HTTP API (port 443 — works on Render Free tier and sends to ANY recipient with verified Gmail sender)
  if (env.BREVO_API_KEY) {
    try {
      const sender = parseFromHeader(env.MAIL_FROM || env.SMTP_USER || '');
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: sender.name, email: sender.email },
          to: [{ email: options.to }],
          subject: options.subject,
          htmlContent: options.html,
          textContent: options.text,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        const body = await response.text();
        console.error('[Mailer/Brevo] Failed to send email:', response.status, body);
        return { sent: false, provider: 'brevo', error: `Brevo HTTP ${response.status}` };
      }

      return { sent: true, provider: 'brevo' };
    } catch (err: any) {
      console.error('[Mailer/Brevo] Error:', err?.message || err);
      return { sent: false, provider: 'brevo', error: err?.message || 'Brevo error' };
    }
  }

  // 2. Resend HTTP API (port 443 — works on Render Free tier)
  if (env.RESEND_API_KEY) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.MAIL_FROM,
          to: [options.to],
          subject: options.subject,
          html: options.html,
          text: options.text,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        const body = await response.text();
        console.error('[Mailer/Resend] Failed to send email:', response.status, body);
        return { sent: false, provider: 'resend', error: `Resend HTTP ${response.status}` };
      }

      return { sent: true, provider: 'resend' };
    } catch (err: any) {
      console.error('[Mailer/Resend] Error:', err?.message || err);
      return { sent: false, provider: 'resend', error: err?.message || 'Resend error' };
    }
  }

  // 3. Fallback to SMTP via Nodemailer (with strict timeouts so requests never hang)
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    try {
      const secure =
        env.SMTP_SECURE !== undefined
          ? env.SMTP_SECURE === 'true'
          : env.SMTP_PORT === 465;

      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: env.MAIL_FROM || env.SMTP_USER,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });

      return { sent: true, provider: 'smtp' };
    } catch (err: any) {
      console.error('[Mailer/SMTP] Error:', err?.message || err);
      return { sent: false, provider: 'smtp', error: err?.message || 'SMTP error' };
    }
  }

  // 4. Not configured — log safely in dev without exposing tokens to HTTP clients
  if (env.NODE_ENV !== 'production') {
    console.warn(`[Mailer] Email provayder sozlanmagan (BREVO_API_KEY, RESEND_API_KEY yoki SMTP_*). Qabul qiluvchi: ${options.to}`);
  }
  return { sent: false, provider: 'none', error: 'Email provayder sozlanmagan' };
}

export async function sendPasswordResetEmail(params: {
  to: string;
  firstName: string;
  resetUrl: string;
}): Promise<SendMailResult> {
  const safeName = params.firstName || 'Foydalanuvchi';
  const subject = 'DokonPro — Parolni tiklash havolasi';
  const text = [
    `Salom, ${safeName}!`,
    '',
    'DokonPro hisobingiz parolini tiklash bo‘yicha so‘rov qabul qilindi.',
    `Yangi parol o‘rnatish uchun ushbu havolaga o‘ting (havola 1 soat amal qiladi):`,
    params.resetUrl,
    '',
    'Agar bu so‘rovni siz yubormagan bo‘lsangiz, ushbu xatni e’tiborsiz qoldiring.',
  ].join('\n');

  const html = `
    <div style="font-family: 'Inter', Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden;">
      <div style="background: #1e3a5f; padding: 20px 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 18px; letter-spacing: 0.5px;">DOKONPRO</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">Parolni tiklash xizmati • dokonpro.uz</p>
      </div>
      <div style="padding: 24px; color: #1f2937; font-size: 14px; line-height: 1.6;">
        <p style="margin-top: 0;">Salom, <strong>${safeName}</strong>!</p>
        <p>DokonPro hisobingiz parolini tiklash bo‘yicha so‘rov qabul qilindi. Yangi parol o‘rnatish uchun quyidagi tugmani bosing:</p>
        <div style="text-align: center; margin: 24px 0;">
          <a href="${params.resetUrl}" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 28px; border-radius: 10px; font-size: 14px;">
            Yangi parol o‘rnatish
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280;">Havola 1 soat davomida amal qiladi. Agar tugma ishlamasa, ushbu manzilni brauzerga nusxalang:</p>
        <p style="font-size: 11px; color: #2563eb; word-break: break-all;">${params.resetUrl}</p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
        <p style="font-size: 11px; color: #9ca3af; margin-bottom: 0;">Agar bu so‘rovni siz yubormagan bo‘lsangiz, ushbu xatni e’tiborsiz qoldiring.</p>
      </div>
    </div>
  `;

  return sendMail({ to: params.to, subject, html, text });
}

export async function sendTemporaryPasswordEmail(params: {
  to: string;
  firstName: string;
  businessName: string;
  temporaryPassword: string;
}): Promise<SendMailResult> {
  const loginUrl = `${env.FRONTEND_URL}/login`;
  const subject = 'DokonPro — Vaqtinchalik kirish paroli';
  const text = [
    `Salom, ${params.firstName || 'Foydalanuvchi'}!`,
    '',
    `DokonPro texnik yordam xizmati tomonidan "${params.businessName}" do‘koni uchun parolingiz tiklandi.`,
    `Sayt: ${loginUrl}`,
    `Login (Email): ${params.to}`,
    `Vaqtinchalik parol: ${params.temporaryPassword}`,
    '',
    'Xavfsizlik uchun tizimga kirgach Sozlamalar bo‘limidan parolni o‘zgartirishingizni tavsiya qilamiz.',
  ].join('\n');

  const html = `
    <div style="font-family: 'Inter', Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden;">
      <div style="background: #1e3a5f; padding: 20px 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 18px;">DOKONPRO</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">Kirish paroli tiklandi • dokonpro.uz</p>
      </div>
      <div style="padding: 24px; color: #1f2937; font-size: 14px; line-height: 1.6;">
        <p style="margin-top: 0;">Salom, <strong>${params.firstName || 'Foydalanuvchi'}</strong>!</p>
        <p><strong>${params.businessName}</strong> do‘koni uchun kirish parolingiz tiklandi:</p>
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin: 16px 0; font-size: 13px;">
          <div><strong>Login:</strong> ${params.to}</div>
          <div style="margin-top: 6px;"><strong>Vaqtinchalik parol:</strong> <code style="background: #ecfdf5; color: #047857; padding: 2px 8px; border-radius: 6px; font-weight: 700;">${params.temporaryPassword}</code></div>
        </div>
        <div style="text-align: center; margin: 20px 0;">
          <a href="${loginUrl}" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; font-weight: 700; padding: 11px 24px; border-radius: 10px; font-size: 14px;">
            Tizimga kirish
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; margin-bottom: 0;">Tizimga kirganingizdan so‘ng <strong>Sozlamalar</strong> bo‘limidan parolni o‘zingizga qulay parolga almashtiring.</p>
      </div>
    </div>
  `;

  return sendMail({ to: params.to, subject, html, text });
}
