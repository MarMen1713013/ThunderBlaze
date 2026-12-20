export const multipartThreshold = 64 * 1024 ** 2;
export const partSize = 16 * 1024 ** 2;
export const uploadLimit = 10_000 * partSize; // S3 numbers parts from 1 to 10,000.
export const durations = [3600, 86400, 259200, 604800];

export interface Settings {
  endpoint: string;
  bucket: string;
  keyId: string;
  expires: number;
}

export class UserError extends Error {}
export class TemporaryError extends UserError {}

export function validate(input: Settings): Settings {
  const endpoint = input.endpoint.trim().replace(/\/$/, "");
  if (!/^https:\/\/s3\.[a-z0-9]+(?:-[a-z0-9]+)*\.backblazeb2\.com$/.test(endpoint)) {
    throw new UserError("Inserisci l’endpoint HTTPS regionale del bucket Backblaze.");
  }
  const bucket = input.bucket.trim();
  if (!/^[a-zA-Z0-9-]{6,63}$/.test(bucket)) {
    throw new UserError("Controlla il nome del bucket B2 (6–63 lettere, cifre o trattini).");
  }
  const keyId = input.keyId.trim();
  if (!/^[A-Za-z0-9]+$/.test(keyId)) throw new UserError("Controlla l’Application Key ID.");
  if (!durations.includes(input.expires)) throw new UserError("Seleziona una durata valida.");
  return {endpoint, bucket, keyId, expires: input.expires};
}
