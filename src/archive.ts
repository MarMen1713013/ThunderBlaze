import { BlobReader, ZipWriter } from "@zip.js/zip.js/lib/zip-core-custom.js";
import { partSize, UserError } from "./config";

// The stream provides backpressure while B2 is busy. No cleartext or password is
// written to disk, and the archive never has to fit in one ArrayBuffer.
export async function* archiveParts(file: File, entry: string, password: string, signal: AbortSignal, sizeReady: (size: number) => void) {
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const reader = stream.readable.getReader();
  const writer = new ZipWriter(stream.writable, {
    useWebWorkers: false, password, encryptionStrength: 3, zipCrypto: false
  });
  const writing = (async () => {
    const result = await writer.add(entry, new BlobReader(file), {signal});
    if (!result.encrypted || result.zipCrypto) throw new Error();
    await writer.close();
  })();
  // Unblock a pending read even if the encoder fails before writing its first byte.
  const cancel = () => { void reader.cancel().catch(() => {}); };
  void writing.catch(cancel);
  signal.addEventListener("abort", cancel, {once: true});
  try {
    let buffer = new Uint8Array(partSize);
    let used = 0, size = 0;
    for (;;) {
      signal.throwIfAborted();
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      for (let offset = 0; offset < value.length;) {
        const length = Math.min(value.length - offset, partSize - used);
        buffer.set(value.subarray(offset, offset + length), used);
        offset += length;
        used += length;
        if (used === partSize) {
          yield buffer.buffer;
          buffer = new Uint8Array(partSize);
          used = 0;
        }
      }
    }
    await writing;
    sizeReady(size);
    if (used) yield buffer.buffer.slice(0, used);
  } catch {
    signal.throwIfAborted();
    throw new UserError("Impossibile creare lo ZIP protetto. Il file originale non è stato inviato.");
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    await writing.catch(() => {});
  }
}
