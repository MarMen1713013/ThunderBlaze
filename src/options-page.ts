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
  if (password.value !== confirm.value) {
    alert.textContent = "Le password non coincidono.";
    confirm.focus();
    return;
  }
  submit.disabled = true;
  const pending = message({action: "upload", expires: Number(expires.value), password: password.value});
  password.value = confirm.value = "";
  await pending;
  submit.disabled = false;
});
export {};
