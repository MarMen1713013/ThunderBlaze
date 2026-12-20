import type { Transfer } from "./progress";

const uploading = new Set<string>();

// XHR has upload progress but no redirect: "error". Reject redirects before
// the browser can resend a file. Ignore traffic outside our active object URLs.
messenger.webRequest.onHeadersReceived.addListener(details => {
  if (details.method === "PUT" && details.statusCode >= 300 && details.statusCode < 400 &&
      uploading.has(details.url)) return {cancel: true};
}, {urls: ["https://*.backblazeb2.com/*"], types: ["xmlhttprequest"]}, ["blocking"]);

export async function putWithProgress(url: string, headers: Headers, body: ArrayBuffer, signal: AbortSignal,
  transfer: Transfer, part: number) {
  const AnonymousXHR = XMLHttpRequest as new (options: {mozAnon: true}) => XMLHttpRequest;
  const xhr = new AnonymousXHR({mozAnon: true});
  const cancel = () => xhr.abort();
  signal.throwIfAborted();
  const target = new URL(url).href;
  uploading.add(target);
  signal.addEventListener("abort", cancel, {once: true});
  try {
    return await new Promise<Response>((resolve, reject) => {
      xhr.open("PUT", target);
      for (const [key, value] of headers) xhr.setRequestHeader(key, value);
      transfer.begin(part);
      xhr.upload.onprogress = event => transfer.update(part, Math.min(event.loaded, body.byteLength));
      xhr.onerror = xhr.onabort = xhr.ontimeout = () => reject(new Error("Trasferimento interrotto"));
      xhr.onload = () => {
        if (xhr.responseURL !== target || xhr.status < 200 || xhr.status > 599) {
          reject(new Error("Risposta inattesa"));
          return;
        }
        const etag = xhr.getResponseHeader("ETag");
        if (xhr.status < 300) transfer.confirm(part, body.byteLength);
        resolve(new Response(xhr.status >= 400 ? xhr.responseText : null, {
          status: xhr.status, headers: etag ? {ETag: etag} : {}
        }));
      };
      xhr.send(body);
    });
  } finally {
    signal.removeEventListener("abort", cancel);
    uploading.delete(target);
  }
}
