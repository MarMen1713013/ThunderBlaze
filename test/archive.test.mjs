import test from "node:test";
import assert from "node:assert/strict";
import { BlobReader, Uint8ArrayWriter, ZipReader } from "@zip.js/zip.js/lib/zip-core-custom.js";
import { account, file, provider } from "./provider.mjs";

const password = "test-only-à-long-passphrase";
async function protect(app, input) {
  await app.save();
  const result = app.events.onFileUpload(account, input);
  const [url] = app.windows.values();
  await app.events.message({action: "upload", expires: 86400, password}, {url});
  return result;
}

test("lo ZIP AES richiede la password, contiene il file originale e non espone la password", async () => {
  let request;
  const app = provider({autoConfirm: false, fetch: async (url, opts) => {
    request = {url,...opts};
    return new Response();
  }});
  const result = await protect(app, file);
  assert.equal(result.error, undefined);
  assert.equal(result.templateInfo.download_password_protected, true);
  assert.equal(new URL(result.url).searchParams.get("X-Amz-Expires"), "86400");
  assert.ok(new URL(request.url).pathname.endsWith(".zip"));
  assert.equal(request.headers.get("content-type"), "application/zip");
  assert.ok(!JSON.stringify([result, app.storage, [...request.headers]]).includes(password));
  const reader = new ZipReader(new BlobReader(new Blob([request.body])), {useWebWorkers: false});
  const [entry] = await reader.getEntries();
  assert.ok(entry.filename === file.name);
  assert.ok(entry.encrypted && !entry.zipCrypto);
  await assert.rejects(entry.getData(new Uint8ArrayWriter(), {password: "wrong"}));
  const bytes = await entry.getData(new Uint8ArrayWriter(), {password, checkSignature: true});
  assert.equal(Buffer.from(bytes).toString(), "hello");
  await reader.close();
});

test("in caso di errore di lettura non viene caricato il file in chiaro", async () => {
  let calls = 0;
  const app = provider({autoConfirm: false, fetch: async () => { calls++; return new Response(); }});
  const result = await protect(app, {...file, data: {size: 5, slice() {throw Error();}}});
  assert.ok(result.error);
  assert.equal(calls, 0);
});

test("ZIP multipart inviato in ordine, senza leggere integralmente il file sorgente", async () => {
  const size = 64 * 1024 ** 2 + 1;
  const data = new File([new Uint8Array(size)], "input.bin");
  data.arrayBuffer = () => assert.fail("lettura integrale");
  const parts = [];
  const app = provider({autoConfirm: false, fetch: async (url, {method, body}) => {
    const params = new URL(url).searchParams;
    if (params.has("uploads")) return new Response("<InitiateMultipartUploadResult><UploadId>id</UploadId></InitiateMultipartUploadResult>");
    if (method === "PUT") {
      const n = Number(params.get("partNumber"));
      parts[n - 1] = body;
      return new Response(null, {headers: {ETag: String(n)}});
    }
    return new Response("<CompleteMultipartUploadResult><ETag>final</ETag></CompleteMultipartUploadResult>");
  }});
  const result = await protect(app, {...file, data});
  assert.equal(result.error, undefined);
  const reader = new ZipReader(new BlobReader(new Blob(parts)), {useWebWorkers: false});
  const [entry] = await reader.getEntries();
  assert.ok(entry.encrypted);
  const bytes = await entry.getData(new Uint8ArrayWriter(), {password, checkSignature: true});
  assert.equal(bytes.byteLength, size);
  assert.ok(Buffer.from(bytes).equals(Buffer.alloc(size)));
  await reader.close();
});
