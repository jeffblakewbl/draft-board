// v2 firestore (no blobs)
const admin = require("firebase-admin");

exports.handler = async (event) => {
  const draftId =
    (event.queryStringParameters && event.queryStringParameters.draftId) ||
    process.env.DEFAULT_DRAFT_ID ||
    "current";

  const store = getStore("wbl-draft-sync");
  const key = `${draftId}.json`;

  const raw = await store.get(key);
  const data = raw ? JSON.parse(raw) : { draftedNames: [] };

  return {
    statusCode: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    body: JSON.stringify({
      draftId,
      draftedNames: Array.isArray(data.draftedNames) ? data.draftedNames : [],
    }),
  };
};
