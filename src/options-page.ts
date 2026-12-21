import { bytes, duration } from "./format";
import type { Snapshot } from "./progress";

const form = document.querySelector("form")!;
const expires = document.querySelector<HTMLSelectElement>("#expires")!;
const password = document.querySelector<HTMLInputElement>("#password")!;
const confirm = document.querySelector<HTMLInputElement>("#confirm")!;
const submit = document.querySelector<HTMLButtonElement>("[type=submit]")!;
const alert = document.querySelector<HTMLElement>("[role=alert]")!;

async function message(request: OptionMessage) {
  try {
    const result = await messenger.runtime.sendMessage(request);
    if (result?.error) alert.textContent = result.error;
    return result;
  } catch {
    alert.textContent = "Opzioni non disponibili. Chiudi la finestra e riprova.";
  }
}

function render(item: Snapshot) {
  form.hidden = true;
  document.querySelector<HTMLElement>("#transfer")!.hidden = false;
  document.title = "ThunderBlaze · Caricamento";
  document.querySelector("#heading")!.textContent = "Caricamento";
  document.querySelector("#filename")!.textContent = item.name;
  document.querySelector("[role=status]")!.textContent = item.phase;
  document.querySelector("#percent")!.textContent = (item.estimated ? "≈" : "") + item.percent + "%";
  document.querySelector("progress")!.value = item.percent;
  document.querySelector("#amount")!.textContent = bytes(item.sent) +
    (item.estimated ? " inviati · Stima fino alla chiusura dello ZIP" : " di " + bytes(item.total));
  document.querySelector("#elapsed")!.textContent = duration(item.elapsed);
  document.querySelector("#speed")!.textContent = item.speed ? bytes(item.speed) + "/s" : "—";
  document.querySelector("#remaining")!.textContent = item.seconds ? duration(item.seconds) : "—";
  setTimeout(refresh, 500);
}

async function refresh() {
  const result = await message({action: "options"});
  if (result?.progress) return render(result.progress);
  if (!result?.expires) return;
  document.querySelector("#filename")!.textContent = result.name ?? "";
  expires.value = String(result.expires);
  submit.disabled = false;
}

void refresh();
const cancel = () => message({action: "cancel"});
const hide = () => message({action: "hide"});
document.querySelector("#cancel")!.addEventListener("click", cancel);
document.querySelector("#stop")!.addEventListener("click", cancel);
document.querySelector("#hide")!.addEventListener("click", hide);
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (form.hidden) void hide();
  else void cancel();
});
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (submit.disabled) return;
  if (password.value !== confirm.value) {
    alert.textContent = "Le password non coincidono.";
    confirm.focus();
    return;
  }
  submit.disabled = true;
  const pending = message({action: "upload", expires: Number(expires.value), password: password.value});
  password.value = confirm.value = "";
  const result = await pending;
  if (result?.progress) {
    alert.textContent = "";
    return render(result.progress);
  }
  submit.disabled = false;
});
export {};
