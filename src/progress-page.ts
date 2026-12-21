import { bytes, duration } from "./format";

const main = document.querySelector("main")!;
const template = document.querySelector("template")!;

async function refresh() {
  try {
    const [tab] = await messenger.tabs.query({currentWindow: true, active: true});
    const transfers = await messenger.runtime.sendMessage({action: "progress", tabId: tab.id});
    const content = document.createDocumentFragment();
    if (!transfers.length) content.append("Nessun caricamento in corso in questo messaggio.");
    for (const item of transfers) {
      const row = template.content.cloneNode(true) as DocumentFragment;
      row.querySelector("bdi")!.textContent = item.name;
      row.querySelector("span")!.textContent = (item.estimated ? "≈" : "") + item.percent + "%";
      row.querySelector("progress")!.value = item.percent;
      row.querySelector("div")!.textContent = item.phase + " · " + bytes(item.sent) +
        (item.estimated ? " inviati" : " di " + bytes(item.total));
      const info = ["Durata " + duration(item.elapsed)];
      if (item.speed) info.push(bytes(item.speed) + "/s");
      if (item.seconds) info.push("circa " + duration(item.seconds) + " rimanenti");
      if (item.estimated) info.push("Stima fino alla chiusura dello ZIP");
      row.querySelector("small")!.textContent = info.join(" · ");
      content.append(row);
    }
    main.replaceChildren(content);
  } catch {
    main.textContent = "Stato non disponibile.";
  }
  setTimeout(refresh, 750);
}

void refresh();
export {};
