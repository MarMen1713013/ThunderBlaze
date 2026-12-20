const form = document.querySelector("form")!;
const expires = document.querySelector<HTMLSelectElement>("#expires")!;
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

void message({action: "options"}).then(result => {
  if (!result?.expires) return;
  document.querySelector("#filename")!.textContent = result.name ?? "";
  expires.value = String(result.expires);
  submit.disabled = false;
});

const cancel = () => message({action: "cancel"});
document.querySelector("#cancel")!.addEventListener("click", cancel);
document.addEventListener("keydown", event => { if (event.key === "Escape") void cancel(); });
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  await message({action: "upload", expires: Number(expires.value)});
  submit.disabled = false;
});
export {};
