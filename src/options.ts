import { durations, UserError } from "./config";

export interface LinkOptions {
  expires: number;
  password?: string;
}

interface Prompt {
  name: string;
  defaults: LinkOptions;
  windowId?: number;
  finish(value?: LinkOptions, error?: UserError): void;
}

const prompts = new Map<string, Prompt>();

messenger.windows.onRemoved.addListener(id => {
  for (const prompt of prompts.values()) {
    if (prompt.windowId === id) prompt.finish();
  }
});

export function chooseOptions(name: string, expires: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const url = messenger.runtime.getURL("options.html") + "?id=" + crypto.randomUUID();
  return new Promise<LinkOptions | undefined>((resolve, reject) => {
    const cancel = () => prompt.finish();
    const prompt: Prompt = {
      name, defaults: {expires},
      finish(value, error) {
        if (!prompts.delete(url)) return;
        signal.removeEventListener("abort", cancel);
        if (prompt.windowId !== undefined) void messenger.windows.remove(prompt.windowId).catch(() => {});
        if (error) reject(error);
        else resolve(value);
      }
    };
    prompts.set(url, prompt);
    signal.addEventListener("abort", cancel, {once: true});
    messenger.windows.create({type: "popup", url, width: 440, height: 485}).then(win => {
      if (!prompts.has(url)) void messenger.windows.remove(win.id).catch(() => {});
      else prompt.windowId = win.id;
    }).catch(() => prompt.finish(undefined, new UserError("Impossibile aprire le opzioni del link.")));
  });
}

export function handleOptions(message: OptionMessage, senderUrl?: string) {
  const prompt = senderUrl && prompts.get(senderUrl);
  if (!prompt) return {error: "Richiesta scaduta."};
  if (message.action === "options") return {name: prompt.name, ...prompt.defaults};
  if (message.action === "cancel") prompt.finish();
  else {
    if (!durations.includes(message.expires)) return {error: "Durata non valida."};
    if (message.password !== undefined && typeof message.password !== "string") return {error: "Password non valida."};
    prompt.finish({expires: message.expires, password: message.password});
  }
  return {};
}
