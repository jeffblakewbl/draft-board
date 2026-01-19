exports.handler = async () => {
  return {
    statusCode: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    body: JSON.stringify({
      ok: true,
      note: "THIS IS THE NEW DRAFT-STATE TEST",
      time: new Date().toISOString()
    })
  };
};
