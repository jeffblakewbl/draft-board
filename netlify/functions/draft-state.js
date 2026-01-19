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

exports.handler = async (event) => {
  try {
    const draftId =
      (event.queryStringParameters && event.queryStringParameters.draftId) ||
      process.env.DEFAULT_DRAFT_ID ||
      "current";

    const db = initFirestore();
    const snap = await db.collection("drafts").doc(draftId).get();
    const data = snap.exists ? snap.data() : {};

    return {
      statusCode: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
      body: JSON.stringify({
        draftId,
        draftedNames: Array.isArray(data.draftedNames) ? data.draftedNames : [],
      }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
