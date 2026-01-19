const crypto = require("crypto");
const { getStore } = require("@netlify/blobs");

function timingSafeEqual(a, b) {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function verifySlackSignature(headers, rawBody) {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) return false;

  const timestamp = headers["x-slack-request-timestamp"];
  const signature = headers["x-slack-signature"];
  if (!timestamp || !signature) return false;

  const ts = Number(timestamp);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > 60 * 5) return false;

  const base = `v0:${timestamp}:${rawBody}`;
  const hmac = crypto.createHmac("sha256", signingSecret).update(base).digest("hex");
  const expected = `v0=${hmac}`;

  return timingSafeEqual(expected, signature);
}

function extractPlayerName(text) {
  const m = (text || "").match(/\bselect\s+(?:[A-Z]{1,2}\s+)?(.+?)\s*$/i);
  if (!m) return null;
  return m[1].replace(/[\*`_~]/g, "").replace(/[\.,;:!\)\]]+$/g, "").trim();
}

exports.handler = async (event) => {
  const headers = Object.fromEntries(
    Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
  );
  const rawBody = event.body || "";

  // Slack URL verification
  try {
    const payload = rawBody ? JSON.parse(rawBody) : {};
    if (payload.type === "url_verification" && payload.challenge) {
      return { statusCode: 200, headers: { "content-type": "text/plain" }, body: payload.challenge };
    }
  } catch {}

  // Verify Slack signature (security)
  if (!verifySlackSignature(headers, rawBody)) {
    return { statusCode: 401, body: "Invalid Slack signature" };
  }

  const payload = JSON.parse(rawBody);
  const ev = payload.event || {};
  if (!(ev.type === "message" && !ev.subtype)) {
    return { statusCode: 200, body: "OK" };
  }

  const name = extractPlayerName(ev.text || "");
  if (!name) return { statusCode: 200, body: "OK" };

  const draftId = process.env.DEFAULT_DRAFT_ID || "current";

  const store = getStore("wbl-draft-sync");
  const key = `${draftId}.json`;

  const existingRaw = await store.get(key);
  const existing = existingRaw ? JSON.parse(existingRaw) : { draftedNames: [] };

  if (!existing.draftedNames.includes(name)) {
    existing.draftedNames.push(name);
    await store.set(key, JSON.stringify(existing));
  }

  return { statusCode: 200, body: "OK" };
};
