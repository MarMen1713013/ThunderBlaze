# ThunderBlaze

## License

GNU General Public License v3.0 or later (`GPL-3.0-or-later`)

## Italiano

### Sommario

Condividi allegati da Thunderbird con link temporanei al tuo bucket Backblaze B2. Scegli la scadenza per file e proteggi il contenuto con uno ZIP.

### Descrizione

Allega un file, scegli Converti in… → ThunderBlaze e imposta la durata del link. Puoi scegliere 1 ora, 24 ore, 3 giorni o 7 giorni. Il destinatario apre il link nel browser e non deve installare l’estensione.

Per proteggere il contenuto, inserisci una password. ThunderBlaze crea sul dispositivo uno ZIP AES-256. Comunica la password su un canale separato. Per estrarre il contenuto serve un programma compatibile con ZIP AES.

Dopo aver premuto Carica, nella stessa finestra puoi seguire la percentuale, il tempo trascorso, la velocità media e il tempo residuo stimato. Puoi nasconderla e rivedere i trasferimenti dal pulsante ThunderBlaze nella finestra di composizione. I file sopra 64 MiB vengono caricati in parti con tentativi automatici in caso di errori temporanei.

L’interfaccia è in italiano. L’estensione è gratuita. Occorrono un account Backblaze B2, un bucket privato e una chiave di lettura e scrittura limitata al bucket. Il servizio di archiviazione può comportare costi.

Backblaze riceve il file o lo ZIP, il nome e i dati tecnici necessari al trasferimento. Chiunque abbia il link può scaricare il file fino alla scadenza. La scadenza non elimina il file dal bucket. Endpoint, bucket, identificativo e durata predefinita restano nel profilo. La chiave segreta va reinserita a ogni riavvio. Nessuna telemetria.

## English

### Summary

Share Thunderbird attachments through expiring links to your private Backblaze B2 bucket. Choose a lifetime per file and optionally encrypt a ZIP.

### Description

Attach a file, convert it using ThunderBlaze and choose a link lifetime of one hour, one day, three days or seven days. Recipients can download the file in a browser without installing the extension.

Set a password to create an AES-256 ZIP on your device. Share the password separately. Recipients need a ZIP reader that supports AES encryption. The archive filename and entry name remain visible.

The upload window shows the percentage, elapsed time, average speed and estimated time remaining. You can hide it and check your transfers from the compose toolbar button. Files over 64 MiB are uploaded in parts. Temporary failures trigger retries of individual parts.

The interface is in Italian. The extension is free. You need a Backblaze B2 account, a private bucket and a read/write application key restricted to that bucket. Storage provider charges may apply.

Backblaze receives the file or encrypted ZIP, its name and transfer metadata. Anyone with the link can download the file until expiry. Link expiry leaves the file in the bucket. The profile stores the endpoint, bucket, key ID and default lifetime. Reenter the secret key after each restart. No telemetry.

## Support

- https://github.com/MarMen1713013/ThunderBlaze/issues
- https://github.com/MarMen1713013/ThunderBlaze
