import { durations, UserError } from "./config";
import { Transfer } from "./progress";

export interface Selection {
  expires: number;
  password?: string;
  progress: Transfer;
  close(): void;
}

interface Prompt {
  name: string;
  expires: number;
  windowId?: number;
  progress?: Transfer;
  start(expires: number, password?: string): Transfer;
  cancel(): void;
  close(): void;
}

const prompts = new Map<string, Prompt>();

messenger.windows.onRemoved.addListener(id => {
  for (const prompt of prompts.values()) {
    if (prompt.windowId === id) {
      prompt.windowId = undefined;
      prompt.close();
    }
  }
});

export function chooseOptions(file: TbFile, expires: number, controller: AbortController, tabId?: number) {
  const {signal} = controller;
  signal.throwIfAborted();
  const url = messenger.runtime.getURL("options.html") + "?id=" + crypto.randomUUID();
  return new Promise<Selection | undefined>((resolve, reject) => {
    const prompt: Prompt = {
      name: file.name, expires,
      start(duration, password) {
        const progress = new Transfer(tabId, file.name, file.data.size);
        prompt.progress = progress;
        resolve({expires: duration, password, progress, close: prompt.close});
        return progress;
      },
      cancel: () => controller.abort(),
      close() {
        if (!prompts.delete(url)) return;
        signal.removeEventListener("abort", prompt.close);
        if (prompt.windowId !== undefined) void messenger.windows.remove(prompt.windowId).catch(() => {});
        // Closing the window after confirmation only hides the transfer.
        if (!prompt.progress) resolve(undefined);
      }
    };
    prompts.set(url, prompt);
    signal.addEventListener("abort", prompt.close, {once: true});
    messenger.windows.create({type: "popup", url, width: 440, height: 485}).then(win => {
      if (!prompts.has(url)) void messenger.windows.remove(win.id).catch(() => {});
      else prompt.windowId = win.id;
    }).catch(() => {
      reject(new UserError("Impossibile aprire le opzioni del link."));
      prompt.close();
    });
  });
}

export function handleOptions(message: OptionMessage, senderUrl?: string) {
  const prompt = senderUrl && prompts.get(senderUrl);
  if (!prompt) return {error: "Richiesta scaduta."};
  if (message.action === "hide") {
    if (prompt.progress) prompt.close();
    return {};
  }
  if (message.action === "cancel") {
    prompt.cancel();
    return {};
  }
  if (message.action === "options") {
    return prompt.progress ? {progress: prompt.progress.snapshot()} : {name: prompt.name, expires: prompt.expires};
  }
  if (prompt.progress) return {error: "Caricamento già avviato."};
  if (!durations.includes(message.expires)) return {error: "Durata non valida."};
  if (message.password !== undefined && typeof message.password !== "string") return {error: "Password non valida."};
  return {progress: prompt.start(message.expires, message.password).snapshot()};
}
