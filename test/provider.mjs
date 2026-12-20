import { readFileSync } from "node:fs";
import { DOMParser } from "@xmldom/xmldom";
import { runInNewContext } from "node:vm";

const background = readFileSync(new URL("../dist/addon/background.js", import.meta.url), "utf8");
const origin = "moz-extension://thunderblaze-test/";
const settings = {bucket: "bucket-test", endpoint: "https://s3.eu-central-003.backblazeb2.com", keyId: "testKeyId", expires: 3600};
const secret = "secret-for-tests";
const name = "caffè & !.txt";
const file = {id: 42, name, data: new File(["hello"], name, {type: "text/plain"})};
const account = {id: "account1"};

function provider({fetch, storage = {}, uuid = crypto.randomUUID.bind(crypto), timer = setTimeout, autoConfirm = true, xhr, now = () => 0} = {}) {
  const events = {};
  const badges = [];
  const windows = new Map();
  let nextWindow = 1;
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
    performance: {now}, XMLHttpRequest: xhr, Blob, Response, CompressionStream, DecompressionStream, ReadableStream, WritableStream, TransformStream, TextDecoder, URL, Headers, AbortController, AbortSignal, DOMParser, setTimeout: timer, clearTimeout, ArrayBuffer, Uint8Array, TextEncoder, Date: FixedDate,
    crypto: {randomUUID: uuid, getRandomValues: crypto.getRandomValues.bind(crypto), subtle: crypto.subtle}, fetch,
    messenger: {
      composeAction: {setBadgeText: async details => { badges.push(details); }},
      webRequest: {onHeadersReceived: register("headers")},
      windows: {
        onRemoved: register("closed"),
        async create({url}) {
          const id = nextWindow++;
          windows.set(id, url);
          if (autoConfirm) queueMicrotask(async () => {
            const {expires} = await events.message({action: "options"}, {url});
            await events.message({action: "upload", expires}, {url});
          });
          return {id};
        },
        async remove(id) { windows.delete(id); }
      },
      cloudFile, runtime: {getURL: path => origin + path, onMessage: register("message")},
      storage: {local: {
        get: async key => ({[key]: storage[key]}),
        set: async value => Object.assign(storage, value),
        remove: async key => { delete storage[key]; }
      }}
    }
  });
  const send = (message, id = account.id) => events.message(message, {url: origin + "settings.html?accountId=" + id});
  return {events, send, storage, windows, badges, save: (values = settings) => send({action: "save", settings: values, secret})};
}

export { account, file, provider, secret, settings };
