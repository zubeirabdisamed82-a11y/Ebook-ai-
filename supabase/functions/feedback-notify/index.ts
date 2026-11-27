// Supabase Edge Function: feedback-notify
// Sends Resend email notifications for feedback submissions (to admin)
// and administrator replies (to user).
// Deploy with: supabase functions deploy feedback-notify

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface FeedbackNotifyPayload {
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
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!serviceRoleKey || authHeader !== `Bearer ${serviceRoleKey}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  const resendFrom = Deno.env.get('RESEND_FROM_EMAIL');
  if (!resendApiKey || !resendFrom) {
    return new Response(JSON.stringify({ sent: false, status: 'disabled', reason: 'Resend not configured' }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const payload = (await req.json()) as FeedbackNotifyPayload;
  if (!payload.to?.length || !payload.title || !payload.message) {
    return new Response(JSON.stringify({ error: 'Invalid notification payload' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const safeTitle = escapeHtml(payload.title);
  const safeMessage = escapeHtml(payload.message).replace(/\n/g, '<br/>');
  const safeUrl = escapeHtml(payload.dashboardUrl);

  const html =
    payload.type === 'feedback_submitted'
      ? `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0A0A0A; max-width: 600px;">
        <h2 style="margin: 0 0 12px;">New Ebook AI Feedback</h2>
        <p style="margin: 0 0 8px; color: #404040;"><strong>From:</strong> ${escapeHtml(payload.userName || 'User')} (${escapeHtml(payload.userEmail || '')})</p>
        <p style="margin: 0 0 8px; color: #404040;"><strong>Category:</strong> ${escapeHtml(payload.category || 'General Feedback')}</p>
        <p style="margin: 0 0 16px; color: #404040;"><strong>Title:</strong> ${safeTitle}</p>
        <div style="border: 1px solid #E8E8E8; border-radius: 12px; padding: 16px; background: #FAFAFA; margin-bottom: 20px;">
          ${safeMessage}
        </div>
        <a href="${safeUrl}" style="display: inline-block; background: #0A0A0A; color: #FFFFFF; text-decoration: none; padding: 10px 20px; border-radius: 999px; font-weight: 600;">
          Open Admin Feedback Dashboard
        </a>
      </div>`
      : `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0A0A0A; max-width: 600px;">
        <h2 style="margin: 0 0 12px;">New Reply from Ebook AI Support</h2>
        <p style="margin: 0 0 8px; color: #404040;"><strong>Topic:</strong> ${safeTitle}</p>
        ${payload.status ? `<p style="margin: 0 0 16px; color: #404040;"><strong>Status:</strong> ${escapeHtml(payload.status)}</p>` : ''}
        <div style="border: 1px solid #E8E8E8; border-radius: 12px; padding: 16px; background: #FAFAFA; margin-bottom: 20px;">
          ${safeMessage}
        </div>
        <a href="${safeUrl}" style="display: inline-block; background: #0A0A0A; color: #FFFFFF; text-decoration: none; padding: 10px 20px; border-radius: 999px; font-weight: 600;">
          View Conversation in Settings
        </a>
      </div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: resendFrom,
      to: payload.to,
      subject: payload.subject,
      html,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    return new Response(
      JSON.stringify({ sent: false, status: 'failed', error: `Resend HTTP ${res.status}: ${errBody}` }),
      { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  const data = (await res.json()) as { id?: string };
  return new Response(JSON.stringify({ sent: true, status: 'sent', id: data.id ?? null }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
