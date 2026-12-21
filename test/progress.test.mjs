import test from "node:test";
import assert from "node:assert/strict";
import {account, file, provider, secret} from "./provider.mjs";

const popup = {url: "moz-extension://thunderblaze-test/progress.html"};
function fixture(opts = {}) {
  const requests = [];
  let tick = 0;
  let wake;
  class MockXHR {
    upload = {};
    headers = new Headers();
    constructor(options) { this.anonymous = options.mozAnon; }
    open(method, url) { this.method = method; this.responseURL = url; }
    setRequestHeader(k, v) { this.headers.set(k, v); }
    send(body) {
      this.body = body;
      requests.push(this);
      wake?.();
    }
    getResponseHeader(key) { return key === "ETag" ? '"ok"' : null; }
    finish(code = 200) { this.status = code; this.onload(); }
    abort() { this.onabort(); }
  }
  const app = provider({...opts, xhr: MockXHR, now: () => tick});
  return {
    ...app, requests,
    advance(ms) { tick += ms; },
    async wait(n) {
      while (requests.length < n) await new Promise(resolve => {wake = resolve;});
      return requests[n - 1];
    },
    snapshot(tabId = 7) { return app.events.message({action: "progress", tabId}, popup); },
    start(input = file) { return app.events.onFileUpload(account, input, {id: 7}); }
  };
}

test("avanzamento per messaggio, stima, attesa, limite al 99% e pulizia", async () => {
  const app = fixture();
  await app.save();
  const upload = app.start();
  const req = await app.wait(1);
  assert.equal(req.method, "PUT");
  assert.ok(req.anonymous && req.headers.has("authorization"));
  assert.equal((await app.snapshot(8)).length, 0);
  assert.equal((await app.send({action: "progress", tabId: 7})).length, 0);
  app.advance(2000);
  req.upload.onprogress({loaded: 2});
  const [item] = await app.snapshot();
  assert.equal(item.percent, 40);
  assert.equal(item.speed, 1);
  assert.equal(item.seconds, 3);
  assert.ok(!JSON.stringify(item).includes(secret));
  assert.equal(app.badges.at(-1).text, "40%");
  assert.equal(app.badges.at(-1).tabId, 7);
  app.advance(31000);
  assert.equal((await app.snapshot())[0].speed, 0);
  assert.equal((await app.snapshot())[0].seconds, undefined);
  req.upload.onprogress({loaded: 5});
  assert.equal(app.badges.at(-1).text, "99%");
  req.finish();
  assert.ok((await upload).url);
  assert.equal(app.badges.at(-1).text, "");
  assert.equal((await app.snapshot()).length, 0);
});

test("blocca i reindirizzamenti delle sole PUT attive e gestisce l’annullamento", async () => {
  const app = fixture();
  await app.save();
  const upload = app.start();
  const req = await app.wait(1);
  const event = {method: "PUT", url: req.responseURL, statusCode: 307};
  assert.equal(app.events.headers(event).cancel, true);
  assert.equal(app.events.headers({...event, url: event.url + "-other"}), undefined);
  assert.equal(app.events.headers({...event, statusCode: 200}), undefined);
  app.events.onFileUploadAbort(account, file.id);
  assert.equal((await upload).aborted, true);
  assert.equal(app.events.headers(event), undefined);
  assert.equal((await app.snapshot()).length, 0);
});

test("le parti simultanee si sommano, il nuovo tentativo sostituisce i byte precedenti", async () => {
  const app = fixture({
    timer: fn => setTimeout(fn, 0),
    fetch: async (url, {method}) => method === "DELETE" ? new Response() :
      new Response("<InitiateMultipartUploadResult><UploadId>test</UploadId></InitiateMultipartUploadResult>")
  });
  await app.save();
  const upload = app.start({...file, data: {size: 70 * 1024 ** 2, slice: () => file.data}});
  await app.wait(3);
  for (const req of app.requests) req.upload.onprogress({loaded: 3});
  assert.equal((await app.snapshot())[0].sent, 9);
  app.requests[0].finish(503);
  const retry = await app.wait(4);
  retry.upload.onprogress({loaded: 1});
  assert.equal((await app.snapshot())[0].sent, 7);
  app.events.onFileUploadAbort(account, file.id);
  assert.equal((await upload).aborted, true);
  assert.equal(app.badges.at(-1).text, "");
});

test("la finestra mostra durata, percentuale e stima anche senza scheda di composizione", async () => {
  const app = fixture({autoConfirm: false});
  await app.save();
  const upload = app.events.onFileUpload(account, file, null);
  const [url] = app.windows.values();
  const ask = action => app.events.message({action, expires: 3600}, {url});
  assert.equal((await ask("upload")).progress.percent, 0);
  const req = await app.wait(1);
  assert.equal(app.windows.size, 1);
  assert.ok((await ask("upload")).error);
  app.advance(2000);
  req.upload.onprogress({loaded: 2});
  const {progress} = await ask("options");
  assert.equal(progress.elapsed, 2);
  assert.equal(progress.percent, 40);
  assert.equal(progress.speed, 1);
  assert.equal(progress.seconds, 3);
  assert.equal(app.badges.length, 0);
  assert.ok(!JSON.stringify(progress).includes(secret));
  req.finish();
  assert.ok((await upload).url);
  assert.equal(app.windows.size, 0);
  assert.ok((await ask("options")).error);
});

test("nascondere o chiudere il monitor lascia attivo il trasferimento", async () => {
  for (const hide of [true, false]) {
    const app = fixture();
    await app.save();
    const upload = app.start();
    const req = await app.wait(1);
    const [[id, url]] = app.windows;
    if (hide) await app.events.message({action: "hide"}, {url});
    else {
      app.windows.delete(id);
      app.events.closed(id);
    }
    assert.equal(app.windows.size, 0);
    assert.ok((await app.events.message({action: "cancel"}, {url})).error);
    req.upload.onprogress({loaded: 3});
    assert.equal((await app.snapshot())[0].percent, 60);
    req.finish();
    assert.ok((await upload).url);
  }
});

test("i monitor sono isolati e annullano soltanto il proprio allegato", async () => {
  const app = fixture({autoConfirm: false});
  await app.save();
  const a = app.start();
  const b = app.start({...file, id: 43});
  const [first, second] = [...app.windows.values()].map(url => ({url}));
  await app.events.message({action: "upload", expires: 3600, password: "example-only"}, first);
  const zip = await app.wait(1);
  await app.events.message({action: "upload", expires: 3600}, second);
  const req = await app.wait(2);
  zip.upload.onprogress({loaded: 1});
  req.upload.onprogress({loaded: 3});
  const report = await app.events.message({action: "options"}, first);
  assert.ok(!JSON.stringify(report).includes("example-only"));
  assert.equal(report.progress.sent, 1);
  assert.equal((await app.events.message({action: "options"}, second)).progress.sent, 3);
  await app.events.message({action: "cancel"}, first);
  assert.ok((await a).aborted);
  assert.equal(app.windows.size, 1);
  req.finish(403);
  assert.match((await b).error, /403/);
  assert.equal(app.windows.size, 0);
  assert.equal((await app.snapshot()).length, 0);
});
