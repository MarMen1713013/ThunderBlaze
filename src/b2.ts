import { SignatureV4 } from "@smithy/signature-v4";
import { HttpRequest } from "@smithy/protocol-http";
import { Sha256 } from "@aws-crypto/sha256-js";
import { type Settings, uploadLimit, validate, UserError } from "./config";

function encodeSegment(name: string) {
  return encodeURIComponent(name).replace(/[!'()*]/g, c =>
    "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

export async function upload(settings: Settings, secret: string, file: File, name: string, signal: AbortSignal) {
  const {endpoint, bucket, keyId, expires} = validate(settings);
  if (file.size > uploadLimit) throw new UserError("Il limite per allegato è 64 MiB.");
  const hostname = new URL(endpoint).hostname;
  const signer = new SignatureV4({
    credentials: {accessKeyId: keyId, secretAccessKey: secret},
    service: "s3", region: hostname.split(".")[1], sha256: Sha256, uriEscapePath: false
  });
  const cleanName = name.replace(/[/\\\u0000-\u001f\u007f]/g, "_").replace(/^\.{1,2}$/, "_") || "allegato";
  const path = "/" + bucket + "/attachments/" + crypto.randomUUID() + "/" + encodeSegment(cleanName);
  const objectUrl = endpoint + path;
  const body = await file.arrayBuffer();
  signal.throwIfAborted();
  const request = new HttpRequest({
    protocol: "https:", hostname, path, method: "PUT", body,
    headers: {host: hostname, "content-type": file.type || "application/octet-stream"}
  });
  const signed = await signer.sign(request);
  const headers = new Headers(signed.headers);
  headers.delete("host"); // fetch supplies the Host header from the validated URL.
  let response: Response;
  try {
    response = await fetch(objectUrl, {
      method: "PUT", headers, body, signal, redirect: "error", credentials: "omit"
    });
  } catch {
    throw new UserError("Upload B2 interrotto. Verifica rete ed endpoint.");
  }
  if (!response.ok) {
    const xml = await response.text();
    const code = /<Code>([A-Za-z0-9]{1,64})<\/Code>/.exec(xml)?.[1];
    throw new UserError("Upload B2: HTTP " + response.status + (code ? " (" + code + ")" : ""));
  }
  signal.throwIfAborted();
  const date = new Date();
  try {
    const get = await signer.presign(new HttpRequest({
      protocol: "https:", hostname, path, method: "GET",
      headers: {host: hostname, "x-amz-content-sha256": "UNSIGNED-PAYLOAD"}
    }), {expiresIn: expires, signingDate: date});
    const url = new URL(objectUrl);
    for (const [key, value] of Object.entries(get.query ?? {})) {
      if (typeof value === "string") url.searchParams.set(key, value);
    }
    return {
      url: url.href,
      templateInfo: {download_expiry_date: {timestamp: date.getTime() + expires * 1000}}
    };
  } catch {
    throw new UserError("Upload completato, generazione del link di download fallita.");
  }
}
