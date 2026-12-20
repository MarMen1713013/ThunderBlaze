interface TbAccount { id: string; configured: boolean }
interface TbFile { id: number; name: string; data: File }
interface TbEvent<F> { addListener(listener: F): void }
declare const messenger: {
  windows: {
    create(options: {type: "popup"; url: string; width: number; height: number}): Promise<{id: number}>;
    remove(id: number): Promise<void>;
    onRemoved: TbEvent<(id: number) => void>;
  };
  cloudFile: {
    getAllAccounts(): Promise<TbAccount[]>;
    getAccount(id: string): Promise<TbAccount | undefined>;
    updateAccount(id: string, values: {configured: boolean; uploadSizeLimit?: number}): Promise<TbAccount | undefined>;
    onAccountAdded: TbEvent<(account: TbAccount) => void>;
    onAccountDeleted: TbEvent<(id: string) => void>;
    onFileUpload: TbEvent<(account: TbAccount, file: TbFile) => Promise<object>>;
    onFileDeleted: TbEvent<(account: TbAccount, id: number) => void>;
    onFileUploadAbort: TbEvent<(account: TbAccount, id: number) => void>;
  };
  storage: {local: {
    get(key: string): Promise<Record<string, import("./config").Settings>>;
    set(values: Record<string, import("./config").Settings>): Promise<void>;
    remove(key: string): Promise<void>;
  }};
  runtime: {
    getURL(path: string): string;
    onMessage: TbEvent<(message: SettingsMessage | OptionMessage, sender: {url?: string}) => Promise<object>>;
    sendMessage(message: OptionMessage): Promise<{name?: string; expires?: number; error?: string}>;
    sendMessage(message: SettingsMessage): Promise<{settings?: import("./config").Settings; ready?: boolean; error?: string}>;
  };
};
interface SettingsMessage {
  action: "read" | "save";
  settings?: import("./config").Settings;
  secret?: string;
}
type OptionMessage = {action: "options"} | {action: "cancel"} | {action: "upload"; expires: number; password?: string};
