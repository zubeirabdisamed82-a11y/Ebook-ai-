import { getServerEnv } from '../config/env.js';
import { getEffectiveSupabaseConfig, resolveProviderValues } from '../integrationsStore.js';
import { getUserNotificationPreferencesById } from './settingsStore.js';

export type EmailTemplateName =
  | 'welcome'
  | 'subscription_active'
  | 'feedback_submitted_admin'
  | 'feedback_reply_user'
  | 'clerk_verification_code'
  | 'clerk_reset_password_code';

interface SendEmailParams {
  userId?: string | null;
  to: string;
  template: EmailTemplateName;
  data?: Record<string, string>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatOtpExpirationCopy(ttlSeconds: number | null | undefined): string {
  if (typeof ttlSeconds !== 'number' || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    return 'This code expires automatically after a short time.';
  }
  const rounded = Math.round(ttlSeconds);
  if (rounded >= 60 && rounded % 60 === 0) {
    const minutes = rounded / 60;
    return `This code expires in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  }
  if (rounded > 60) {
    const minutes = Math.floor(rounded / 60);
    const seconds = rounded % 60;
    return `This code expires in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} and ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
  }
  return `This code expires in ${rounded} ${rounded === 1 ? 'second' : 'seconds'}.`;
}

function buildEmailContent(template: EmailTemplateName, data: Record<string, string> = {}) {
  if (template === 'subscription_active') {
    const plan = escapeHtml(data.planName || 'Pro');
    return {
      subject: `Your Ebook AI ${plan} plan is active`,
      html: `<p>Welcome to Ebook AI ${plan}.</p><p>Your workspace subscription and credits are now active.</p>`,
    };
  }
  if (template === 'feedback_submitted_admin') {
    const title = escapeHtml(data.title || 'User Feedback');
    const category = escapeHtml(data.category || 'General Feedback');
    const userName = escapeHtml(data.userName || 'User');
    const userEmail = escapeHtml(data.userEmail || '');
    const message = escapeHtml(data.message || '').replace(/\n/g, '<br/>');
    const dashboardUrl = escapeHtml(data.dashboardUrl || '');
    return {
      subject: `[Ebook AI Feedback · ${category}] ${data.title || 'New submission'}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0A0A0A; max-width: 600px;">
          <h2 style="margin: 0 0 12px;">New Ebook AI Feedback</h2>
          <p style="margin: 0 0 6px;"><strong>From:</strong> ${userName} (${userEmail})</p>
          <p style="margin: 0 0 6px;"><strong>Category:</strong> ${category}</p>
          <p style="margin: 0 0 14px;"><strong>Title:</strong> ${title}</p>
          <div style="border: 1px solid #E8E8E8; border-radius: 12px; padding: 14px; background: #FAFAFA; margin-bottom: 18px;">${message}</div>
          ${dashboardUrl ? `<a href="${dashboardUrl}" style="display:inline-block;background:#0A0A0A;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600;">Open Admin Feedback Dashboard</a>` : ''}
        </div>`,
    };
  }
  if (template === 'feedback_reply_user') {
    const title = escapeHtml(data.title || 'Your Feedback');
    const status = escapeHtml(data.status || 'In Progress');
    const message = escapeHtml(data.message || '').replace(/\n/g, '<br/>');
    const dashboardUrl = escapeHtml(data.dashboardUrl || '');
    return {
      subject: `Reply on your Ebook AI feedback: ${data.title || 'Support Update'}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0A0A0A; max-width: 600px;">
          <h2 style="margin: 0 0 12px;">New Reply from Ebook AI</h2>
          <p style="margin: 0 0 6px;"><strong>Topic:</strong> ${title}</p>
          <p style="margin: 0 0 14px;"><strong>Status:</strong> ${status}</p>
          <div style="border: 1px solid #E8E8E8; border-radius: 12px; padding: 14px; background: #FAFAFA; margin-bottom: 18px;">${message}</div>
          ${dashboardUrl ? `<a href="${dashboardUrl}" style="display:inline-block;background:#0A0A0A;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600;">View Reply in Settings</a>` : ''}
        </div>`,
    };
  }
  return {
    subject: 'Welcome to Ebook AI',
    html: '<p>Welcome to Ebook AI. Start turning your ideas, stories, and imagination into books.</p>',
  };
}

export interface EmailEventRecord {
  userId?: string | null;
  recipientEmail: string;
  template: EmailTemplateName;
  status: 'disabled' | 'sent' | 'failed';
  providerId?: string | null;
  errorMessage?: string | null;
}

export async function recordEmailEvent(entry: EmailEventRecord) {
  const supa = getEffectiveSupabaseConfig();
  if (!supa.fullEnabled || !supa.url || !supa.serviceRoleKey) {
    return;
  }
  try {
    await fetch(`${supa.url}/rest/v1/email_events`, {
      method: 'POST',
      headers: {
        apikey: supa.serviceRoleKey,
        Authorization: `Bearer ${supa.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_id: entry.userId ?? null,
        recipient_email: entry.recipientEmail,
        template: entry.template,
        status: entry.status,
        provider_id: entry.providerId ?? null,
        error_message: entry.errorMessage ?? null,
      }),
    });
  } catch {
    // Non-fatal if table not yet migrated
  }
}

export async function sendClerkOtpEmail(params: {
  to: string;
  code: string;
  ttlRequested?: number | null;
  templateSlug?: string | null;
}): Promise<{
  sent: boolean;
  status: 'disabled' | 'sent' | 'failed';
  providerId?: string | null;
  errorMessage?: string | null;
  statusCode?: number;
}> {
  const slug = (params.templateSlug || '').toLowerCase();
  const isPasswordReset = slug.includes('reset_password');
  const template: EmailTemplateName = isPasswordReset
    ? 'clerk_reset_password_code'
    : 'clerk_verification_code';

  const { values, configStatus } = await resolveProviderValues('resend');
  if (configStatus !== 'enabled' || !values.apiKey || !values.fromEmail) {
    console.info(`email disabled (template=${template})`);
    await recordEmailEvent({
      userId: null,
      recipientEmail: params.to,
      template,
      status: 'disabled',
    });
    return {
      sent: false,
      status: 'disabled',
      errorMessage: 'Resend email delivery is not configured.',
    };
  }

  const safeCode = escapeHtml(params.code.trim());
  const expiryLine = formatOtpExpirationCopy(params.ttlRequested);
  const subject = isPasswordReset
    ? 'Your Ebook AI password reset code'
    : 'Your Ebook AI verification code';
  const heading = isPasswordReset
    ? 'Reset your Ebook AI password'
    : 'Verify your email for Ebook AI';
  const intro = isPasswordReset
    ? 'Enter this verification code in Ebook AI to confirm your password reset request.'
    : 'Enter this verification code in Ebook AI to finish signing in or creating your account.';

  const html = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#FFFFFF;color:#0A0A0A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FFFFFF;padding:40px 20px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;border:1px solid #E4E4E7;border-radius:16px;padding:32px;background-color:#FFFFFF;">
            <tr>
              <td>
                <p style="margin:0 0 20px;font-size:15px;font-weight:700;letter-spacing:-0.02em;color:#0A0A0A;">Ebook AI</p>
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;font-weight:700;letter-spacing:-0.02em;color:#0A0A0A;">${escapeHtml(heading)}</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#52525B;">${escapeHtml(intro)}</p>
                <div style="margin:0 0 20px;padding:18px 20px;border:1px solid #D4D4D8;border-radius:12px;background-color:#FAFAFA;text-align:center;">
                  <span style="display:inline-block;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:30px;line-height:1.2;font-weight:700;letter-spacing:0.25em;color:#0A0A0A;">${safeCode}</span>
                </div>
                <p style="margin:0 0 16px;font-size:13.5px;line-height:1.5;color:#52525B;">${escapeHtml(expiryLine)}</p>
                <hr style="border:none;border-top:1px solid #E4E4E7;margin:24px 0;" />
                <p style="margin:0;font-size:12.5px;line-height:1.55;color:#71717A;">If you didn&apos;t request this code, you can safely ignore this email. Someone may have typed your email address by mistake.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    'Ebook AI',
    '',
    heading,
    intro,
    '',
    `Verification code: ${params.code.trim()}`,
    expiryLine,
    '',
    "If you didn't request this code, you can safely ignore this email.",
  ].join('\n');

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${values.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: values.fromEmail,
        to: [params.to],
        subject,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const errorMessage = `Resend HTTP ${res.status}`;
      await recordEmailEvent({
        userId: null,
        recipientEmail: params.to,
        template,
        status: 'failed',
        errorMessage,
      });
      return {
        sent: false,
        status: 'failed',
        errorMessage,
        statusCode: res.status,
      };
    }

    const body = (await res.json()) as { id?: string };
    await recordEmailEvent({
      userId: null,
      recipientEmail: params.to,
      template,
      status: 'sent',
      providerId: body.id ?? null,
    });
    return {
      sent: true,
      status: 'sent',
      providerId: body.id ?? null,
    };
  } catch {
    const errorMessage = 'Network error contacting Resend';
    await recordEmailEvent({
      userId: null,
      recipientEmail: params.to,
      template,
      status: 'failed',
      errorMessage,
    });
    return {
      sent: false,
      status: 'failed',
      errorMessage,
    };
  }
}

async function tryInvokeFeedbackEdgeFunction(payload: {
  type: 'feedback_submitted' | 'feedback_reply';
  to: string[];
  subject: string;
  userName?: string;
  userEmail?: string;
  category?: string;
  title: string;
  message: string;
  status?: string;
  dashboardUrl: string;
}): Promise<{ handled: boolean; sent: boolean; status: 'disabled' | 'sent' | 'failed'; id?: string | null }> {
  const supa = getEffectiveSupabaseConfig();
  if (!supa.fullEnabled || !supa.url || !supa.serviceRoleKey) {
    return { handled: false, sent: false, status: 'disabled' };
  }

  try {
    const res = await fetch(`${supa.url}/functions/v1/feedback-notify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${supa.serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    // If Edge Function is not deployed (404) or unavailable, allow direct Resend fallback
    if (res.status === 404) {
      return { handled: false, sent: false, status: 'disabled' };
    }

    const body = (await res.json().catch(() => ({}))) as {
      sent?: boolean;
      status?: 'disabled' | 'sent' | 'failed';
      id?: string | null;
    };
    if (res.ok && body.sent) {
      return { handled: true, sent: true, status: 'sent', id: body.id ?? null };
    }
    if (body.status === 'disabled') {
      // Edge function lacked RESEND env; fall back to local/store Resend check
      return { handled: false, sent: false, status: 'disabled' };
    }
    return { handled: true, sent: false, status: 'failed' };
  } catch {
    return { handled: false, sent: false, status: 'disabled' };
  }
}

/**
 * Lazy Resend transactional email helper.
 * When Resend is disabled/misconfigured, skips sending, logs "email disabled",
 * records status="disabled" in email_events, and never reports the email as sent.
 */
export async function sendTransactionalEmail(
  params: SendEmailParams,
): Promise<{ sent: boolean; status: 'disabled' | 'sent' | 'failed' | 'skipped_preference' }> {
  const { values, configStatus } = await resolveProviderValues('resend');

  if (configStatus !== 'enabled' || !values.apiKey || !values.fromEmail) {
    console.info(`email disabled (template=${params.template})`);
    await recordEmailEvent({
      userId: params.userId,
      recipientEmail: params.to,
      template: params.template,
      status: 'disabled',
    });
    return { sent: false, status: 'disabled' };
  }

  const content = buildEmailContent(params.template, params.data);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${values.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: values.fromEmail,
        to: [params.to],
        subject: content.subject,
        html: content.html,
      }),
    });

    if (!res.ok) {
      await recordEmailEvent({
        userId: params.userId,
        recipientEmail: params.to,
        template: params.template,
        status: 'failed',
        errorMessage: `Resend HTTP ${res.status}`,
      });
      return { sent: false, status: 'failed' };
    }

    const body = (await res.json()) as { id?: string };
    await recordEmailEvent({
      userId: params.userId,
      recipientEmail: params.to,
      template: params.template,
      status: 'sent',
      providerId: body.id ?? null,
    });
    return { sent: true, status: 'sent' };
  } catch {
    await recordEmailEvent({
      userId: params.userId,
      recipientEmail: params.to,
      template: params.template,
      status: 'failed',
      errorMessage: 'Network error contacting Resend',
    });
    return { sent: false, status: 'failed' };
  }
}

export async function sendFeedbackAdminNotification(params: {
  userId: string;
  userName: string;
  userEmail: string;
  category: string;
  title: string;
  message: string;
  appUrl: string;
}): Promise<{
  sent: boolean;
  status: 'sent' | 'disabled' | 'failed' | 'no_admin_email';
  channel: 'edge_function' | 'resend' | 'none';
}> {
  const env = getServerEnv();
  const adminRecipients = env.integrationsPanel.adminEmails;
  if (adminRecipients.length === 0) {
    console.info('feedback admin notification skipped (ADMIN_EMAILS not set)');
    return { sent: false, status: 'no_admin_email', channel: 'none' };
  }

  const dashboardUrl = `${params.appUrl.replace(/\/$/, '')}/app/admin/feedback`;
  const edgeRes = await tryInvokeFeedbackEdgeFunction({
    type: 'feedback_submitted',
    to: adminRecipients,
    subject: `[Ebook AI Feedback · ${params.category}] ${params.title}`,
    userName: params.userName,
    userEmail: params.userEmail,
    category: params.category,
    title: params.title,
    message: params.message,
    dashboardUrl,
  });

  if (edgeRes.handled) {
    await recordEmailEvent({
      userId: params.userId,
      recipientEmail: adminRecipients[0],
      template: 'feedback_submitted_admin',
      status: edgeRes.sent ? 'sent' : 'failed',
      providerId: edgeRes.id ?? null,
    });
    return {
      sent: edgeRes.sent,
      status: edgeRes.sent ? 'sent' : 'failed',
      channel: 'edge_function',
    };
  }

  let anySent = false;
  let lastStatus: 'sent' | 'disabled' | 'failed' = 'disabled';
  for (const recipient of adminRecipients) {
    const res = await sendTransactionalEmail({
      userId: params.userId,
      to: recipient,
      template: 'feedback_submitted_admin',
      data: {
        userName: params.userName,
        userEmail: params.userEmail,
        category: params.category,
        title: params.title,
        message: params.message,
        dashboardUrl,
      },
    });
    if (res.sent) anySent = true;
    if (res.status === 'sent' || res.status === 'failed' || res.status === 'disabled') {
      lastStatus = res.status;
    }
  }

  return {
    sent: anySent,
    status: anySent ? 'sent' : lastStatus,
    channel: anySent ? 'resend' : 'none',
  };
}

export async function sendFeedbackReplyEmail(params: {
  recipientUserId: string;
  recipientEmail: string;
  title: string;
  status: string;
  replyBody: string;
  appUrl: string;
}): Promise<{
  sent: boolean;
  status: 'sent' | 'disabled' | 'failed' | 'skipped_preference';
  channel: 'edge_function' | 'resend' | 'preference' | 'none';
}> {
  // Respect user's saved notification preferences in Supabase
  const prefs = await getUserNotificationPreferencesById(params.recipientUserId);
  if (!prefs.emailNotifications || !prefs.feedbackReplyNotifications) {
    return { sent: false, status: 'skipped_preference', channel: 'preference' };
  }

  const dashboardUrl = `${params.appUrl.replace(/\/$/, '')}/app/settings`;
  const edgeRes = await tryInvokeFeedbackEdgeFunction({
    type: 'feedback_reply',
    to: [params.recipientEmail],
    subject: `Reply on your Ebook AI feedback: ${params.title}`,
    title: params.title,
    status: params.status,
    message: params.replyBody,
    dashboardUrl,
  });

  if (edgeRes.handled) {
    await recordEmailEvent({
      userId: params.recipientUserId,
      recipientEmail: params.recipientEmail,
      template: 'feedback_reply_user',
      status: edgeRes.sent ? 'sent' : 'failed',
      providerId: edgeRes.id ?? null,
    });
    return {
      sent: edgeRes.sent,
      status: edgeRes.sent ? 'sent' : 'failed',
      channel: 'edge_function',
    };
  }

  const direct = await sendTransactionalEmail({
    userId: params.recipientUserId,
    to: params.recipientEmail,
    template: 'feedback_reply_user',
    data: {
      title: params.title,
      status: params.status,
      message: params.replyBody,
      dashboardUrl,
    },
  });

  return {
    sent: direct.sent,
    status: direct.status,
    channel: direct.sent ? 'resend' : 'none',
  };
}
