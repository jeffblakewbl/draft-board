const crypto = require("crypto");
const admin = require("firebase-admin");

function initFirestore() {
  if (!admin.apps.length) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    let privateKey = process.env.FIREBASE_PRIVATE_KEY;

    if (privateKey && privateKey.includes("\\n")) privateKey = privateKey.replace(/\\n/g, "\n");

    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("Missing FIREBASE env vars");
    }

    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
    });
  }
  return admin.firestore();
}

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

  const ab = Buffer.from(expected, "utf8");
  const bb = Buffer.from(signature, "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function extractPlayerName(text) {
  // Matches: "... select P Archie Cooper" or "... select Archie Cooper"
  const m = (text || "").match(/\bselect\s+(?:[A-Z]{1,2}\s+)?(.+?)\s*$/i);
  if (!m) return null;
  return m[1].replace(/[\*`_~]/g, "").replace(/[\.,;:!\)\]]+$/g, "").trim();
}

exports.handler = async (event) => {
  try {
    const headers = Object.fromEntries(
      Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
    );
    const rawBody = event.body || "";

    // Slack URL verification
    try {
      const p = rawBody ? JSON.parse(rawBody) : {};
      if (p.type === "url_verification" && p.challenge) {
        return { statusCode: 200, headers: { "content-type": "text/plain" }, body: p.challenge };
      }
    } catch {}

    // Verify signature
    if (!verifySlackSignature(headers, rawBody)) {
      return { statusCode: 401, body: "Invalid Slack signature" };
    }

    const payload = JSON.parse(rawBody);
    const ev = payload.event || {};

    // Only normal channel messages
    if (!(ev.type === "message" && !ev.subtype)) return { statusCode: 200, body: "OK" };

    const name = extractPlayerName(ev.text || "");
    if (!name) return { statusCode: 200, body: "OK" };

    const draftId = process.env.DEFAULT_DRAFT_ID || "current";
    const db = initFirestore();

    await db.collection("drafts").doc(draftId).set(
      {
        draftedNames: admin.firestore.FieldValue.arrayUnion(name),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return { statusCode: 200, body: "OK" };
  } catch (err) {
    return { statusCode: 500, body: `Error: ${err.message}` };
  }
};
