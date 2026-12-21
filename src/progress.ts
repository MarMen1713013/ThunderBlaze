export interface Snapshot {
  name: string;
  percent: number;
  sent: number;
  total: number;
  elapsed: number;
  speed: number;
  seconds?: number;
  phase: string;
  estimated: boolean;
}

const tabs = new Map<number, Set<Transfer>>();

export function snapshots(tabId: number) {
  return Array.from(tabs.get(tabId) ?? [], transfer => transfer.snapshot());
}

export class Transfer {
  private sent = 0;
  private loaded = new Map<number, number>();
  private readonly created = performance.now();
  private start?: number;
  private last = 0;
  private phase = "In coda";
  private estimated = false;
  private retrying = new Set<number>();

  constructor(private tabId: number | undefined, private name: string, private total: number) {
    if (tabId === undefined) return;
    if (!tabs.has(tabId)) tabs.set(tabId, new Set());
    tabs.get(tabId)!.add(this);
    this.badge();
  }

  private badge() {
    if (this.tabId === undefined) return;
    const group = tabs.get(this.tabId);
    let text = "";
    if (group?.size) {
      let sent = 0, total = 0;
      for (const t of group) {
        sent += t.sent;
        total += t.total;
      }
      text = percent(sent, total) + "%";
    }
    void messenger.composeAction.setBadgeText({tabId: this.tabId, text}).catch(() => {});
  }

  prepare(zip: boolean) {
    this.phase = zip ? "Preparazione ZIP" : "Preparazione";
    this.estimated = zip;
  }

  archiveSize(size: number) {
    this.total = size;
    this.estimated = false;
    this.badge();
  }

  begin(part: number) {
    this.start ??= performance.now();
    this.phase = "Invio";
    if (this.loaded.has(part)) {
      this.retrying.add(part);
      this.update(part, 0);
    } else {
      this.loaded.set(part, 0);
    }
  }

  update(part: number, loaded: number) {
    const before = percent(this.sent, this.total);
    this.sent += loaded - (this.loaded.get(part) ?? 0);
    this.loaded.set(part, loaded);
    this.last = performance.now();
    if (percent(this.sent, this.total) !== before) this.badge();
  }

  confirm(part: number, size: number) {
    this.update(part, size);
    this.retrying.delete(part);
  }

  completing() {
    this.phase = "Conferma di Backblaze";
  }

  snapshot(): Snapshot {
    const now = performance.now();
    const waiting = this.phase === "Invio" && now - (this.last || this.start!) >= 30000;
    const elapsed = this.start === undefined ? 0 : (now - this.start) / 1000;
    const speed = elapsed >= 1 && !waiting ? this.sent / elapsed : 0;
    return {
      name: this.name, percent: percent(this.sent, this.total), sent: this.sent, total: this.total, speed,
      elapsed: Math.floor((now - this.created) / 1000),
      seconds: speed && this.total > this.sent ? Math.ceil((this.total - this.sent) / speed) : undefined,
      phase: waiting ? "In attesa di dati" : this.retrying.size ? "Nuovo tentativo" : this.phase,
      estimated: this.estimated
    };
  }

  close() {
    if (this.tabId === undefined) return;
    const group = tabs.get(this.tabId);
    group?.delete(this);
    if (!group?.size) tabs.delete(this.tabId);
    this.badge();
  }
}

// Only Thunderbird's completed FileLink confirms that the final URL is ready.
function percent(sent: number, total: number) {
  return total ? Math.min(99, Math.floor(100 * sent / total)) : 0;
}
