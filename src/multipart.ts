import { partSize, uploadLimit, TemporaryError, UserError } from "./config";

export type Send = (request: {
  method: "POST" | "PUT" | "DELETE";
  query?: Record<string, string>;
  contentType?: string;
  body?: ArrayBuffer | string;
  signal: AbortSignal;
  phase: string;
}) => Promise<Response>;

const parallelParts = 3;

async function resultField(response: Response, root: string, field: string, phase: string) {
  const xml = await response.text();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const element = doc.documentElement;
  // S3 can report a failed completion in the body of an HTTP 200 response.
  if (element.localName === "Error") {
    const code = element.getElementsByTagNameNS("*", "Code")[0]?.textContent ?? "";
    throw new UserError(phase + " fallito" + (/^[A-Za-z0-9]{1,64}$/.test(code) ? " (" + code + ")" : ""));
  }
  const value = element.getElementsByTagNameNS("*", field)[0]?.textContent?.trim();
  if (element.localName !== root || !value) throw new UserError(phase + ": risposta B2 non valida.");
  return value;
}

function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, {once: true});
  });
}

// Only retry idempotent requests. A second initiation could leave an orphaned upload.
async function retry(send: Send, request: Parameters<Send>[0]) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send(request);
    } catch (error) {
      if (!(error instanceof TemporaryError) || attempt >= 2) throw error;
      await delay(500 * 2 ** attempt, request.signal);
    }
  }
}

async function uploadPart(send: Send, uploadId: string, number: number, body: ArrayBuffer, signal: AbortSignal) {
  const query = {partNumber: String(number), uploadId};
  const response = await retry(send, {method: "PUT", query, body, signal, phase: "Upload parte " + number});
  const etag = response.headers.get("ETag");
  if (!etag) throw new UserError("ETag mancante per la parte " + number + ".");
  return etag.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function* fileParts(file: File, signal: AbortSignal) {
  for (let offset = 0; offset < file.size; offset += partSize) {
    signal.throwIfAborted();
    yield await file.slice(offset, Math.min(offset + partSize, file.size)).arrayBuffer();
  }
}

export async function multipartUpload(file: File, contentType: string, send: Send, signal: AbortSignal,
  archive?: (signal: AbortSignal) => AsyncGenerator<ArrayBuffer>) {
  const start = "Avvio multipart";
  const created = await send({method: "POST", query: {uploads: ""}, contentType, signal, phase: start});
  const uploadId = await resultField(created, "InitiateMultipartUploadResult", "UploadId", start);
  const parts: string[] = [];
  const workers = new AbortController();
  const stop = () => workers.abort();
  signal.addEventListener("abort", stop, {once: true});
  const source = archive?.(workers.signal) ?? fileParts(file, workers.signal);
  let next = 0;

  async function worker() {
    while (true) {
      workers.signal.throwIfAborted();
      const {done, value: body} = await source.next();
      if (done) return;
      const index = next++;
      if (index >= uploadLimit / partSize) throw new UserError("Lo ZIP supera il limite di 10.000 parti.");
      const etag = await uploadPart(send, uploadId, index + 1, body, workers.signal);
      parts[index] = "<Part><PartNumber>" + (index + 1) + "</PartNumber><ETag>" + etag + "</ETag></Part>";
    }
  }

  const tasks: Promise<void>[] = [];
  try {
    signal.throwIfAborted();
    for (let i = 0; i < parallelParts; i++) tasks.push(worker());
    await Promise.all(tasks);
    const phase = "Completamento multipart";
    const body = "<CompleteMultipartUpload>" + parts.join("") + "</CompleteMultipartUpload>";
    const completed = await send({method: "POST", query: {uploadId}, body, contentType: "application/xml", signal, phase});
    await resultField(completed, "CompleteMultipartUploadResult", "ETag", phase);
  } catch (error) {
    stop();
    await Promise.allSettled([...tasks, source.return(undefined)]);
    // The user's signal may already be aborted. Only cancel this unfinished upload.
    try {
      await retry(send, {
        method: "DELETE", query: {uploadId}, signal: AbortSignal.timeout(15_000), phase: "Annullamento multipart"
      });
    } catch {
      const reason = error instanceof UserError ? error.message : "Caricamento interrotto.";
      throw new UserError(reason + " Verifica su B2 se ci sono caricamenti incompleti.");
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
