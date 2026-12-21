import test from "node:test";
import assert from "node:assert/strict";
import { account, file, provider, secret, settings } from "./provider.mjs";

test("un evento FileLink produce una PUT e un GET prefirmato conformi ai vettori botocore", async () => {
  let request;
  const app = provider({
    uuid: () => "00000000-0000-4000-8000-000000000001",
    fetch: async (url, options) => { request = {url, ...options}; return new Response(); }
  });
  assert.equal((await app.save()).ready, true);
  const result = await app.events.onFileUpload(account, file);
  assert.equal(result.error, undefined);
  const url = new URL(result.url);
  assert.equal(url.origin + url.pathname, request.url);
  assert.equal(request.method, "PUT");
  assert.equal(request.redirect, "error");
  assert.equal(request.credentials, "omit");
  assert.equal(Buffer.from(request.body).toString(), "hello");
  // Reference signatures generated independently using botocore S3SigV4Auth and S3SigV4QueryAuth.
  assert.match(request.headers.get("authorization"), /Signature=2031a6cc5d2be694e0c2e49d80feaf73934872118cb9422296a1d849abf97d26$/);
  assert.equal(url.searchParams.get("X-Amz-Signature"), "bcc2f3f5bec77573837e46818018ce95fe744566de9acc5f50209ab277dcf3d8");
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "3600");
  assert.equal(result.templateInfo.download_expiry_date.timestamp, Date.parse("2026-01-01T01:00:00Z"));
});

test("due allegati omonimi mantengono URL indipendenti", async () => {
  const app = provider({fetch: async () => new Response()});
  await app.save();
  const results = await Promise.all([42, 43].map(id => app.events.onFileUpload(account, {...file, id})));
  assert.notEqual(new URL(results[0].url).pathname, new URL(results[1].url).pathname);
});

test("rifiuta endpoint estranei o ambigui e scadenze non ammesse prima di salvare", async () => {
  const app = provider();
  for (const endpoint of ["http://s3.eu-central-003.backblazeb2.com", settings.endpoint + ".example.org",
    settings.endpoint + "@example.org", settings.endpoint + ":8443", settings.endpoint + "/path"]) {
    assert.match((await app.save({...settings, endpoint})).error, /endpoint/);
  }
  assert.match((await app.save({...settings, expires: 604801})).error, /durata/);
  assert.equal(Object.keys(app.storage).length, 0);
});

test("segreto per sessione e configurazione indipendente per account", async () => {
  const app = provider();
  await app.save();
  assert.ok(!JSON.stringify(app.storage).includes(secret));
  assert.equal((await app.send({action: "read"}, "account2")).ready, false);
  assert.match((await app.events.onFileUpload({id: "account2"}, file)).error, /chiave/);
  const restarted = provider({storage: app.storage});
  const state = await restarted.send({action: "read"});
  assert.equal(state.ready, false);
  assert.equal(state.settings.bucket, settings.bucket);
  await restarted.events.onAccountDeleted(account.id);
  assert.equal((await restarted.send({action: "read"})).settings, undefined);
});

test("gli errori di B2 espongono fase, HTTP e codice, senza il corpo della risposta", async () => {
  const app = provider({fetch: async () => new Response("<Code>AccessDenied</Code><Message>" + secret + "</Message>", {status: 403})});
  await app.save();
  assert.equal((await app.events.onFileUpload(account, file)).error, "Upload B2: HTTP 403 (AccessDenied)");
});

test("un errore di rete non viene attribuito a credenziali errate", async () => {
  const app = provider({fetch: async () => { throw Error("fetch failed"); }});
  await app.save();
  assert.match((await app.events.onFileUpload(account, file)).error, /rete ed endpoint/);
});

test("annulla una PUT in corso dal corrispondente evento FileLink", async () => {
  let started;
  const sending = new Promise(resolve => { started = resolve; });
  const app = provider({fetch: (_url, {signal}) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", reject, {once: true});
    started();
  })});
  await app.save();
  const result = app.events.onFileUpload(account, file);
  await Promise.race([sending, result.then(() => assert.fail("Upload terminato prima della PUT"))]);
  app.events.onFileUploadAbort(account, file.id);
  assert.equal((await result).aborted, true);
});

test("scadenze indipendenti in due finestre senza modificare il valore dell’account", async () => {
  const app = provider({autoConfirm: false, fetch: async () => new Response()});
  await app.save();
  const first = app.events.onFileUpload(account, file);
  const second = app.events.onFileUpload(account, {...file, id: 43});
  const [a, b] = [...app.windows.values()].map(url => ({url}));
  assert.notEqual(a.url, b.url);
  assert.ok(!a.url.includes(file.name));
  assert.equal((await app.events.message({action: "options"}, b)).expires, settings.expires);
  assert.ok((await app.events.message({action: "upload", expires: 10}, a)).error);
  assert.ok((await app.send({action: "upload", expires: 3600})).error);
  await app.events.message({action: "upload", expires: 86400}, b);
  await app.events.message({action: "upload", expires: 259200}, a);
  assert.equal(new URL((await first).url).searchParams.get("X-Amz-Expires"), "259200");
  assert.equal(new URL((await second).url).searchParams.get("X-Amz-Expires"), "86400");
  assert.equal((await app.send({action: "read"})).settings.expires, settings.expires);
  assert.equal(app.windows.size, 0);
});

test("chiusura, annullamento e rimozione dell’account prima del caricamento non contattano B2", async () => {
  let calls = 0;
  const app = provider({autoConfirm: false, fetch: async () => { calls++; return new Response(); }});
  await app.save();
  for (const action of ["cancel", "closed", "abort", "delete"]) {
    const upload = app.events.onFileUpload(account, file);
    await Promise.resolve();
    const [id, url] = [...app.windows.entries()][0];
    if (action === "closed") { app.windows.delete(id); app.events.closed(id); }
    if (action === "cancel") await app.events.message({action: "cancel"}, {url});
    if (action === "abort") app.events.onFileUploadAbort(account, file.id);
    if (action === "delete") await app.events.onAccountDeleted(account.id);
    assert.equal((await upload).aborted, true);
    assert.equal(app.windows.size, 0);
    assert.ok((await app.events.message({action: "upload", expires: 3600}, {url})).error);
  }
  assert.equal(calls, 0);
});
