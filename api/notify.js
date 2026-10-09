// /api/notify — post a report link to a team channel.
//
// Env: WEBHOOK_URL — a Slack incoming webhook (hooks.slack.com/…) or a
// Discord webhook (discord.com/api/webhooks/…). The format is picked from the
// URL. The webhook URL never reaches the browser.

import { cors, readBody } from './_lib/http.js';
import { rateLimit, sameOrigin } from './_lib/guard.js';

function slackPayload({ title, description, url, list }) {
  return {
    text: `📊 ${title}: ${url}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: `*<${url}|📊 ${title}>*${description ? `\n${description}` : ''}` } },
      ...(list ? [{ type: 'section', text: { type: 'mrkdwn', text: list } }] : []),
      { type: 'context', elements: [{ type: 'mrkdwn', text: 'Shared from Prism' }] },
    ],
  };
}

function discordPayload({ title, description, url, list }) {
  return {
    username: 'Prism',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: `📊 ${title}`,
        url,
        description: [description, list].filter(Boolean).join('\n\n') || 'New report',
        color: 0x4f5bd5,
        footer: { text: 'Prism' },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin requests are not allowed' });
  const hook = process.env.WEBHOOK_URL || process.env.SLACK_WEBHOOK_URL || process.env.DISCORD_WEBHOOK_URL;
  if (!hook) return res.status(501).json({ error: 'Set WEBHOOK_URL (Slack or Discord) on the server to post reports to a channel' });
  if (!rateLimit(req, 'notify', 6)) return res.status(429).json({ error: 'Too many posts — wait a minute' });

  try {
    const body = await readBody(req);
    // Only links back to this app may be posted.
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    let url;
    try {
      url = new URL(body.link);
    } catch {
      return res.status(400).json({ error: 'Invalid link' });
    }
    if (url.host !== host) return res.status(400).json({ error: 'Link must point to this app' });

    const payload = {
      title: String(body.title || 'Report').slice(0, 200),
      description: String(body.description || '').slice(0, 300),
      url: url.toString(),
      list: (Array.isArray(body.charts) ? body.charts : []).slice(0, 10).map((c) => `• ${String(c).slice(0, 90)}`).join('\n'),
    };
    const isSlack = /hooks\.slack\.com/.test(hook);
    const r = await fetch(hook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(isSlack ? slackPayload(payload) : discordPayload(payload)),
    });
    if (!r.ok) return res.status(502).json({ error: `${isSlack ? 'Slack' : 'Discord'} returned ${r.status}` });
    return res.status(200).json({ ok: true, channel: isSlack ? 'Slack' : 'Discord' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
