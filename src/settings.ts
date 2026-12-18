const form = document.querySelector("form")!;
const fields = document.querySelector("fieldset")!;
const status = document.querySelector<HTMLElement>("[role=status]")!;
const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;

async function load() {
  const result = await messenger.runtime.sendMessage({action: "read"});
  if (result.error) {
    status.textContent = result.error;
    return;
  }
  for (const [name, value] of Object.entries(result.settings ?? {})) {
    input(name).value = String(value);
  }
  status.textContent = result.ready ? "Account attivo per questa sessione." : "Inserisci la chiave per attivare l’account.";
  fields.disabled = false;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  fields.disabled = true;
  try {
    const result = await messenger.runtime.sendMessage({
      action: "save", secret: input("secret").value,
      settings: {
        endpoint: input("endpoint").value, bucket: input("bucket").value,
        keyId: input("keyId").value, expires: Number(input("expires").value)
      }
    });
    status.textContent = result.error || "Account attivo per questa sessione.";
    if (!result.error) input("secret").value = "";
  } catch {
    status.textContent = "Salvataggio interrotto. Riapri le impostazioni FileLink.";
  } finally {
    fields.disabled = false;
  }
});
load().catch(() => { status.textContent = "Impossibile aprire le impostazioni FileLink."; });
export {};
