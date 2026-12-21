import { snapshots } from "./progress";
import { chooseOptions, handleOptions, type Selection } from "./options";
import { upload } from "./b2";
import { type Settings, validate, uploadLimit, UserError } from "./config";

const accounts = new Map<string, {settings: Settings; secret: string}>();
const active = new Map<string, AbortController>();
const cloud = messenger.cloudFile;

// Bound memory across accounts, before reading any file or starting a multipart upload.
const waiting = new Set<() => void>();
let available = 2;
async function acquireSlot(signal: AbortSignal) {
  signal.throwIfAborted();
  if (available > 0) {
    available--;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    function cancel() {
      waiting.delete(start);
      reject(signal.reason);
    }
    function start() {
      waiting.delete(start);
      signal.removeEventListener("abort", cancel);
      resolve();
    }
    waiting.add(start);
    signal.addEventListener("abort", cancel, {once: true});
  });
}

function releaseSlot() {
  const next = waiting.values().next().value;
  if (next) next();
  else available++;
}

function lockAccount(id: string) {
  return cloud.updateAccount(id, {configured: false, uploadSizeLimit: uploadLimit});
}
const initialized = cloud.getAllAccounts().then(list => Promise.all(list.map(a => lockAccount(a.id))));
cloud.onAccountAdded.addListener(account => lockAccount(account.id));
cloud.onAccountDeleted.addListener(async id => {
  accounts.delete(id);
  for (const [key, controller] of active) {
    if (key.startsWith(id + ":")) controller.abort();
  }
  await messenger.storage.local.remove("account:" + id);
});

messenger.runtime.onMessage.addListener(async (message, sender) => {
  try {
    if (message.action === "progress") {
      return sender.url === messenger.runtime.getURL("progress.html") ? snapshots(message.tabId) : [];
    }
    if (message.action === "options" || message.action === "upload" || message.action === "cancel" || message.action === "hide") {
      return handleOptions(message, sender.url);
    }
    const page = new URL(sender.url || "about:blank");
    const id = page.searchParams.get("accountId");
    page.search = "";
    if (page.href !== messenger.runtime.getURL("settings.html") || !id || !await cloud.getAccount(id)) {
      throw new UserError("Apri la configurazione dalle impostazioni FileLink.");
    }
    await initialized;
    const key = "account:" + id;
    if (message.action === "read") {
      return {settings: (await messenger.storage.local.get(key))[key], ready: accounts.has(id)};
    }
    if (message.action !== "save" || !message.settings || !message.secret?.trim()) {
      throw new UserError("Inserisci l’Application Key per questa sessione.");
    }
    const settings = validate(message.settings);
    await messenger.storage.local.set({[key]: settings});
    const updated = await cloud.updateAccount(id, {configured: true, uploadSizeLimit: uploadLimit});
    if (!updated) throw new UserError("Account FileLink rimosso.");
    accounts.set(id, {settings, secret: message.secret.trim()});
    return {ready: true};
  } catch (error) {
    return {error: error instanceof UserError ? error.message : "Impossibile leggere o salvare la configurazione."};
  }
});

cloud.onFileUpload.addListener(async (account, file, tab) => {
  const session = accounts.get(account.id);
  if (!session) return {error: "Inserisci la chiave nelle impostazioni di thunderblaze."};
  const key = account.id + ":" + file.id;
  const controller = new AbortController();
  active.set(key, controller);
  let options: Selection | undefined;
  try {
    options = await chooseOptions(file, session.settings.expires, controller, tab?.id);
    if (!options) return {aborted: true};
    const {progress} = options;
    await acquireSlot(controller.signal);
    try {
      progress.prepare(Boolean(options.password));
      const result = await upload({...session.settings, expires: options.expires}, session.secret, file.data, file.name, controller.signal, options.password, progress);
      return controller.signal.aborted ? {aborted: true} : result;
    } finally {
      releaseSlot();
    }
  } catch (error) {
    if (controller.signal.aborted) return {aborted: true};
    return {error: error instanceof UserError ? error.message : "Impossibile preparare o firmare il caricamento."};
  } finally {
    active.delete(key);
    options?.progress.close();
    options?.close();
  }
});
cloud.onFileUploadAbort.addListener((account, fileId) => active.get(account.id + ":" + fileId)?.abort());

// Thunderbird may discard its local attachment while an earlier message still uses the link.
cloud.onFileDeleted.addListener(() => {});
