import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const background = readFileSync(new URL("../dist/addon/background.js", import.meta.url), "utf8");
const origin = "moz-extension://thunderblaze-test/";
const settings = {bucket: "bucket-test", endpoint: "https://s3.eu-central-003.backblazeb2.com", keyId: "testKeyId", expires: 3600};
const secret = "secret-for-tests";
const name = "caffè & !.txt";
const file = {id: 42, name, data: new File(["hello"], name, {type: "text/plain"})};
const account = {id: "account1"};

function provider({fetch, storage = {}, uuid = crypto.randomUUID.bind(crypto)} = {}) {
  const events = {};
  const register = name => ({addListener: listener => { events[name] = listener; }});
  const cloudFile = {
    getAccount: async id => ({id}),
    getAllAccounts: async () => [account],
    updateAccount: async (id, values) => ({id, ...values})
  };
  for (const name of ["onFileUpload", "onFileUploadAbort", "onFileDeleted", "onAccountAdded", "onAccountDeleted"]) {
    cloudFile[name] = register(name);
  }
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : ["2026-01-01T00:00:00Z"])); }
    static now() { return Date.parse("2026-01-01T00:00:00Z"); }
  }
  runInNewContext(background, {
    URL, Headers, AbortController, ArrayBuffer, Uint8Array, TextEncoder, Date: FixedDate,
    crypto: {randomUUID: uuid}, fetch,
    messenger: {
      cloudFile, runtime: {getURL: path => origin + path, onMessage: register("message")},
      storage: {local: {
        get: async key => ({[key]: storage[key]}),
        set: async value => Object.assign(storage, value),
        remove: async key => { delete storage[key]; }
      }}
    }
  });
  const send = (message, id = account.id) => events.message(message, {url: origin + "settings.html?accountId=" + id});
  return {events, send, storage, save: (values = settings) => send({action: "save", settings: values, secret})};
}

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

test("blocca file sopra soglia prima di leggerli", async () => {
  const app = provider();
  await app.save();
  assert.match((await app.events.onFileUpload(account, {...file, data: {size: 64 * 1024 ** 2 + 1}})).error, /64 MiB/);
});
