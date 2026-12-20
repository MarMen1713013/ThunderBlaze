import test from "node:test";
import assert from "node:assert/strict";
import { account, file, provider, secret } from "./provider.mjs";

const partSize = 16 * 1024 ** 2;
const threshold = 4 * partSize;
const uuid = () => "00000000-0000-4000-8000-000000000001";
const uploadId = "test+/=&";
const create = () => new Response('<?xml version="1.0"?><InitiateMultipartUploadResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><UploadId>test+/=&amp;</UploadId></InitiateMultipartUploadResult>');
const part = n => new Response(null, {headers: {ETag: '"part-' + n + '"'}});
const complete = () => new Response('<CompleteMultipartUploadResult><ETag>"final-5"</ETag></CompleteMultipartUploadResult>');
// Small stand-ins for slices in failure tests. The success test uses a real file.
const large = {...file, data: {size: threshold + 3, type: "text/plain", slice: () => file.data}};

async function setup(fetch, timer, id = uuid) {
  const app = provider({fetch, timer, uuid: id});
  await app.save();
  return {events: app.events, send: (f = large) => app.events.onFileUpload(account, f)};
}

test("64 MiB usa PUT semplice, più di 10.000 parti viene respinto prima di leggere", async () => {
  const calls = [];
  const {send} = await setup(async (url, options) => {
    calls.push([options.method, new URL(url).search]);
    return new Response();
  });
  const result = await send({...file, data: {size: threshold, arrayBuffer: () => file.data.arrayBuffer()}});
  assert.ok(result.url);
  const tooBig = await send({...file, data: {size: partSize * 10000 + 1}});
  assert.match(tooBig.error, /10.000 parti/);
  assert.deepEqual(calls, [["PUT", ""]]);
});

test("multipart a 3 parti simultanee, byte integri, ETag in ordine e firme SigV4", async () => {
  const chunks = [1, 2, 3, 4].map(n => Buffer.alloc(partSize, n)).concat(Buffer.from("end"));
  const data = new File(chunks, file.name, {type: "text/plain"});
  data.arrayBuffer = () => assert.fail("lettura integrale");
  const calls = [];
  const started = Promise.withResolvers(), gate = Promise.withResolvers();
  let active = 0, peak = 0;
  const {send} = await setup(async (url, options) => {
    const {method, headers, body} = options;
    const {searchParams, pathname} = new URL(url);
    const number = Number(searchParams.get("partNumber"));
    const call = {method, pathname, number, uploadId: searchParams.get("uploadId"),
      signature: headers.get("authorization").split("Signature=")[1],
      contentType: headers.get("content-type"), redirect: options.redirect, credentials: options.credentials};
    calls.push(call);
    if (searchParams.has("uploads")) return create();
    if (method === "POST") {
      call.xml = body;
      return complete();
    }
    call.valid = Buffer.from(body).equals(chunks[number - 1]);
    peak = Math.max(peak, ++active);
    if (active === 3) started.resolve();
    await started.promise;
    if (number === 1) await gate.promise;
    if (number === 4) gate.resolve();
    active--;
    return part(number);
  });
  const result = await send({...file, data});
  assert.equal(result.error, undefined);
  const url = new URL(result.url);
  assert.equal(url.searchParams.has("uploadId"), false);
  assert.equal(peak, 3);
  assert.deepEqual(calls.map(c => c.method), ["POST", "PUT", "PUT", "PUT", "PUT", "PUT", "POST"]);
  assert.ok(calls.every(c => c.pathname === url.pathname && c.redirect === "error" && c.credentials === "omit"));
  assert.ok(calls.slice(1).every(c => c.uploadId === uploadId));
  assert.ok(calls.slice(1, -1).every(c => c.valid));
  assert.equal(calls[0].contentType, "text/plain");
  assert.equal(calls.at(-1).contentType, "application/xml");
  assert.deepEqual([...calls.at(-1).xml.matchAll(/<PartNumber>(\d+)<\/PartNumber><ETag>"part-(\d+)"<\/ETag>/g)]
    .map(m => [Number(m[1]), Number(m[2])]), [[1,1],[2,2],[3,3],[4,4],[5,5]]);
  // Independent vectors from botocore S3SigV4Auth, including reserved characters in uploadId.
  assert.equal(calls[0].signature, "011f746bb49ad147f072608b8a195c841eb9815430164e2b7b2b0ee070ac30c5");
  assert.equal(calls.find(c => c.number === 5).signature, "47d2bf4d468d609b7baefde52bc824eb07468752d50f965c17d9d6a39a33f7e5");
  assert.equal(calls.at(-1).signature, "bd4d22c7428c9846917300ef8aba5747a2929a66442214273c294d724f83fa31");
});

test("riprova soltanto la parte interrotta, con attesa esponenziale e limite di tentativi", async () => {
  for (const recover of [true, false]) {
    const delays = [], attempts = [], methods = [];
    const {send} = await setup(async (url, {method}) => {
      const params = new URL(url).searchParams;
      methods.push(method);
      if (params.has("uploads")) return create();
      if (method === "DELETE") return new Response();
      if (method === "POST") return complete();
      const n = Number(params.get("partNumber"));
      attempts[n] = (attempts[n] ?? 0) + 1;
      if (n === 2) {
        if (attempts[n] === 1) throw Error("offline");
        if (!recover || attempts[n] === 2) return new Response("", {status: 503});
      }
      return part(n);
    }, (fn, ms) => { delays.push(ms); return setTimeout(fn, 0); });
    const result = await send();
    assert.deepEqual(delays, [500, 1000]);
    assert.equal(attempts[2], 3);
    assert.ok(attempts.every((count, i) => i === 2 || count === 1));
    if (recover) assert.ok(result.url);
    else assert.match(result.error, /parte 2: HTTP 503/);
    assert.equal(methods.at(-1), recover ? "POST" : "DELETE");
  }
});

test("annulla le parti attive prima della DELETE firmata, anche alla rimozione dell’account", async () => {
  for (const remove of [false, true]) {
    const ready = Promise.withResolvers();
    let running = 0, cleanup;
    const {events, send} = await setup(async (url, {method, headers, signal}) => {
      if (method === "POST") return create();
      if (method === "DELETE") {
        cleanup = [running, signal.aborted, new URL(url).searchParams.get("uploadId"),
          headers.get("authorization").split("Signature=")[1]];
        return new Response(null, {status: 204});
      }
      return new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => { running--; reject(signal.reason); });
        if (++running === 3) ready.resolve();
      });
    });
    const pending = send();
    await ready.promise;
    if (remove) await events.onAccountDeleted(account.id);
    else events.onFileUploadAbort(account, large.id);
    assert.equal((await pending).aborted, true);
    assert.deepEqual(cleanup, [0, false, uploadId, "b8896d5d4015aa3fd072554a76b2cde639ee44d81c90b4554cb08726bed75e6b"]);
  }
});

test("una risposta B2 incompleta o un errore XML con HTTP 200 non generano link", async () => {
  for (const [failure, expected] of [
    ["init", /Avvio multipart/], ["etag", /ETag mancante/], ["complete", /Completamento multipart.*InvalidPart/],
    ["invalid", /Completamento multipart.*non valida/], ["forbidden", /HTTP 403.*AccessDenied/]
  ]) {
    const calls = [];
    const {send} = await setup(async (url, {method}) => {
      const params = new URL(url).searchParams;
      calls.push(method);
      if (params.has("uploads")) return failure === "init" ? new Response("<InitiateMultipartUploadResult/>") : create();
      if (method === "DELETE") return new Response();
      if (method === "POST") return failure === "invalid" ? new Response("<Unrelated/>") :
        new Response("<Error><Code>InvalidPart</Code><Message>" + secret + "</Message></Error>");
      if (failure === "etag") return new Response();
      if (failure === "forbidden") return new Response("<Error><Code>AccessDenied</Code></Error>", {status: 403});
      return part(params.get("partNumber"));
    });
    const result = await send();
    assert.equal(result.url, undefined);
    assert.match(result.error, expected);
    assert.ok(!result.error.includes(secret));
    assert.equal(calls.filter(m => m === "DELETE").length, failure === "init" ? 0 : 1);
    if (failure !== "init") assert.equal(calls.at(-1), "DELETE");
    if (failure === "forbidden") assert.ok(calls.filter(m => m === "PUT").length <= 3);
  }
});

test("l’annullamento interrompe anche l’attesa prima del nuovo tentativo", async () => {
  const waiting = Promise.withResolvers();
  let attempts = 0, deletes = 0;
  const {events, send} = await setup(async (url, {method}) => {
    if (method === "POST") return create();
    if (method === "DELETE") { deletes++; return new Response(); }
    const n = new URL(url).searchParams.get("partNumber");
    if (n !== "1") return part(n);
    attempts++;
    return new Response("", {status: 429});
  }, (fn, ms) => { waiting.resolve(); return setTimeout(fn, ms); });
  const result = send();
  await waiting.promise;
  events.onFileUploadAbort(account, large.id);
  assert.equal((await result).aborted, true);
  assert.equal(attempts, 1);
  assert.equal(deletes, 1);
});

test("due trasferimenti alla volta, un allegato annullato in coda non viene letto", async () => {
  const ready = Promise.withResolvers(), release = Promise.withResolvers();
  const reads = [];
  let started = 0;
  const {events, send} = await setup(async () => {
    if (++started === 2) ready.resolve();
    await release.promise;
    return new Response();
  }, undefined, crypto.randomUUID.bind(crypto));
  const transfers = [1, 2, 3, 4].map(id => send({...file, id, data: {
    size: 5, arrayBuffer() { reads.push(id); return file.data.arrayBuffer(); }
  }}));
  await ready.promise;
  assert.deepEqual(reads, [1, 2]);
  events.onFileUploadAbort(account, 3);
  assert.equal((await transfers[2]).aborted, true);
  release.resolve();
  const results = await Promise.all(transfers);
  assert.deepEqual(reads, [1, 2, 4]);
  assert.ok([0, 1, 3].every(i => results[i].url));
});

test("ritenta la pulizia dopo un errore temporaneo, senza ripetere l’avvio o nascondere la causa", async () => {
  for (const recover of [true, false]) {
    const methods = [];
    let deletes = 0;
    const {send} = await setup(async (url, {method}) => {
      methods.push(method);
      if (method === "POST") return create();
      if (method === "PUT") return new Response("", {status: 403});
      if (++deletes === 1) throw Error("offline");
      return new Response(null, {status: recover ? 204 : 403});
    }, fn => setTimeout(fn, 0));
    const result = await send();
    assert.match(result.error, /HTTP 403/);
    assert.equal(result.error.includes("caricamenti incompleti"), !recover);
    assert.equal(methods.filter(m => m === "POST").length, 1);
    assert.equal(deletes, 2);
    assert.equal(result.url, undefined);
  }
});
