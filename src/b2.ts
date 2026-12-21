import type { Transfer } from "./progress";
import { putWithProgress } from "./put";
import { archiveParts } from "./archive";
import { SignatureV4 } from "@smithy/signature-v4";
import { HttpRequest } from "@smithy/protocol-http";
import { Sha256 } from "@aws-crypto/sha256-js";
import { type Settings, multipartThreshold, uploadLimit, validate, UserError, TemporaryError } from "./config";
import { multipartUpload, type Send } from "./multipart";

function encodeSegment(name: string) {
  return encodeURIComponent(name).replace(/[!'()*]/g, c =>
    "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

export async function upload(settings: Settings, secret: string, file: File, name: string, signal: AbortSignal, password?: string, progress?: Transfer) {
  const {endpoint, bucket, keyId, expires} = validate(settings);
  signal.throwIfAborted();
  if (file.size > uploadLimit) throw new UserError("Il file supera il limite di 10.000 parti da 16 MiB.");
  const hostname = new URL(endpoint).hostname;
  const signer = new SignatureV4({
    credentials: {accessKeyId: keyId, secretAccessKey: secret},
    service: "s3", region: hostname.split(".")[1], sha256: Sha256, uriEscapePath: false
  });
  const cleanName = name.replace(/[/\\\u0000-\u001f\u007f]/g, "_").replace(/^\.{1,2}$/, "_") || "allegato";
  const path = "/" + bucket + "/attachments/" + crypto.randomUUID() + "/" + encodeSegment(password ? cleanName + ".zip" : cleanName);
  const objectUrl = endpoint + path;
  const send: Send = async ({method, query, contentType, body, signal, phase}) => {
    signal.throwIfAborted();
    const request = new HttpRequest({
      protocol: "https:", hostname, path, method, query, headers: {host: hostname}, body
    });
    if (contentType) request.headers["content-type"] = contentType;
    // Keep large payload hashing off the background page's main thread.
    if (body instanceof ArrayBuffer) {
      const digest = await crypto.subtle.digest("SHA-256", body);
      request.headers["x-amz-content-sha256"] = Array.from(new Uint8Array(digest),
        byte => byte.toString(16).padStart(2, "0")).join("");
    }
    const signed = await signer.sign(request);
    const headers = new Headers(signed.headers);
    headers.delete("host"); // fetch supplies the Host header from the validated URL.
    const params = Object.entries(query ?? {}).map(([key, value]) => key + "=" + encodeSegment(value));
    const url = params.length ? objectUrl + "?" + params.join("&") : objectUrl;
    signal.throwIfAborted();
    let response: Response;
    try {
      if (method === "PUT" && progress && body instanceof ArrayBuffer && typeof XMLHttpRequest !== "undefined") {
        response = await putWithProgress(url, headers, body, signal, progress, Number(query?.partNumber ?? 1));
      } else {
        if (method === "POST" && query?.uploadId) progress?.completing();
        response = await fetch(url, {method, headers, body, signal, redirect: "error", credentials: "omit"});
      }
    } catch {
      signal.throwIfAborted();
      throw new TemporaryError(phase + " interrotto. Verifica rete ed endpoint.");
    }
    if (!response.ok) {
      const xml = await response.text().catch(() => "");
      const code = /<Code>([A-Za-z0-9]{1,64})<\/Code>/.exec(xml)?.[1];
      const Failure = [408, 429, 500, 502, 503, 504].includes(response.status) ? TemporaryError : UserError;
      throw new Failure(phase + ": HTTP " + response.status + (code ? " (" + code + ")" : ""));
    }
    return response;
  };

  const contentType = password ? "application/zip" : file.type || "application/octet-stream";
  const archive = password ? (stop: AbortSignal) => archiveParts(file, cleanName, password, stop, size => progress?.archiveSize(size)) : undefined;
  if (file.size > multipartThreshold) {
    await multipartUpload(file, contentType, send, signal, archive);
  } else {
    let body: ArrayBuffer;
    if (archive) {
      const blocks: ArrayBuffer[] = [];
      for await (const block of archive(signal)) blocks.push(block);
      body = await new Blob(blocks).arrayBuffer();
    } else {
      body = await file.arrayBuffer();
    }
    await send({method: "PUT", contentType, body, signal, phase: "Upload B2"});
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
      templateInfo: {
        download_expiry_date: {timestamp: date.getTime() + expires * 1000},
        ...(password ? {service_name: "ThunderBlaze · ZIP con password", download_password_protected: true} : {})
      }
    };
  } catch {
    throw new UserError("Upload completato, generazione del link di download fallita.");
  }
}
