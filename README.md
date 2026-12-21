# <img src="public/icons/thunderblaze.svg" width="48" height="48" alt="" align="absmiddle"> ThunderBlaze

[![Scarica ThunderBlaze (.xpi)](assets/download.svg)](https://github.com/MarMen1713013/ThunderBlaze/releases/latest/download/thunderblaze.xpi)

ThunderBlaze carica gli allegati di Thunderbird nel tuo spazio privato su Backblaze B2 e inserisce un link temporaneo nel messaggio. Chi lo riceve può scaricare il file dal browser, senza installare nulla né creare un account.

Scadenza per singolo allegato, ZIP con password e indicatore di avanzamento sono disponibili dalla versione **0.3.0**. Per informazioni sul trattamento dei dati leggi l’[informativa sulla privacy](store/privacy-it.txt).

## Installa l’estensione

1. Usa il pulsante qui sopra per scaricare **`thunderblaze.xpi`**.
2. In Thunderbird Desktop (versione 115 o successiva) apri **☰ → Componenti aggiuntivi e temi**.
3. Dal menu con l’ingranaggio scegli **Installa componente aggiuntivo da file…**, seleziona il file scaricato e conferma.

## Collega il tuo account Backblaze B2

Ti servono un **bucket privato**, cioè lo spazio in cui conservare gli allegati, e una **Application Key** con permessi di lettura e scrittura limitati a quel bucket. Se devi ancora crearli, segui la [guida di Backblaze](https://www.backblaze.com/docs/cloud-storage-developer-quick-start-guide).

In Thunderbird apri **Impostazioni → Composizione → Allegati** e scegli **Aggiungi ThunderBlaze**. Compila i campi con i dati di Backblaze.

| Campo | Cosa inserire |
| --- | --- |
| Endpoint S3 del bucket | L’indirizzo della tua regione indicato nella pagina del bucket, completo di `https://`. Ad esempio `https://s3.eu-central-003.backblazeb2.com`. |
| Nome del bucket privato | Il nome esatto del bucket in cui vuoi salvare i file. |
| Application Key ID | L’identificativo della chiave (`keyID`). |
| Application Key per questa sessione | La chiave segreta (`applicationKey`). Conservala in un gestore di password. |
| Validità del link | 1 ora, 24 ore, 3 giorni o 7 giorni. |

Premi **Salva e attiva**. ThunderBlaze controlla i campi e contatta Backblaze al primo caricamento.

**Quando riavvii Thunderbird**, torna nelle impostazioni dell’account, reinserisci la chiave segreta e premi **Salva e attiva**. ThunderBlaze conserva la chiave solo in memoria per la sessione corrente. Gli altri dati restano salvati.

## Invia un file

1. Scrivi un messaggio e allega il file come al solito.
2. Fai clic destro sull’allegato e scegli **Converti in… → ThunderBlaze**.
3. Nella finestra **Opzioni del link** scegli la durata, inserisci una password se vuoi proteggere il file e premi **Carica**. La scelta vale solo per questo allegato. Per il prossimo ritroverai la durata del tuo account.
4. Attendi che il link compaia nel messaggio, poi invia.

Per la prima prova, invia un piccolo file al tuo indirizzo e apri il link ricevuto. Trovi altre modalità di invio nella [guida di Thunderbird a Filelink](https://support.mozilla.org/it/kb/filelink-allegati-grosse-dimensioni).

## Segui il caricamento

Dalla versione **0.3.1**, quando premi **Carica** la stessa finestra mostra la percentuale, i dati inviati e il tempo trascorso. La velocità media e il tempo residuo stimato compaiono appena ci sono dati sufficienti. Durante la creazione di uno ZIP la dimensione finale può cambiare. Il simbolo ≈ indica una stima.

Puoi premere **Nascondi** o chiudere la finestra per continuare a scrivere mentre il file viene caricato. Per rivedere i dettagli, fai clic su **ThunderBlaze** nella barra della finestra di composizione. Il pulsante mostra la percentuale complessiva degli invii in corso nel messaggio.

Se per 30 secondi non arrivano aggiornamenti durante l’invio, compare **In attesa di dati**. La percentuale si ferma al 99% finché Backblaze conferma il caricamento e il link è pronto. Per interrompere il trasferimento, premi **Annulla caricamento** oppure fai clic destro sull’allegato e scegli il comando di annullamento.

ThunderBlaze usa i permessi di rete per contattare Backblaze e bloccare i reindirizzamenti dei caricamenti in corso. Il controllo riguarda le richieste di invio all’indirizzo dell’allegato.

## Proteggi un allegato con una password

Lascia vuoti i campi della password per caricare il file originale. Se inserisci e confermi una password, ThunderBlaze crea sul tuo dispositivo uno ZIP cifrato con AES-256 e carica solo l’archivio. Anche per i file grandi, le parti vengono cifrate prima dell’invio.

Chiunque abbia il link può scaricare lo ZIP e vedere il nome del file. Per aprirne il contenuto serve un programma compatibile con ZIP AES, come 7-Zip, e la password. Comunicala al destinatario su un altro canale. ThunderBlaze non la salva e non può recuperarla.

## Se il file supera 64 MiB (dalla versione 0.2.0)

ThunderBlaze divide automaticamente il file in parti da 16 MiB. Se la connessione si interrompe, riprova a inviare la parte interessata fino a due volte. Il destinatario riceve un unico link per il file completo.

Quando annulli, ThunderBlaze prova a rimuovere le parti già inviate. Se manca la connessione, controlla anche i caricamenti incompleti su Backblaze.

Il caricamento in parti è sperimentale. Il limite tecnico è di 10.000 parti per file (156,25 GiB). Prima di affidarti a un link per un invio importante, prova a scaricare il file e verifica che sia integro.

## Chi può scaricare il file e per quanto tempo?

**Chiunque abbia il link** può scaricare il file fino alla scadenza, anche se ha ricevuto il messaggio da un’altra persona. La durata parte quando ThunderBlaze crea il link. Se riprendi una vecchia bozza, rimuovi l’allegato Filelink e converti di nuovo il file originale per ottenere un link nuovo.

**Alla scadenza il file resta su Backblaze B2.** Puoi eliminarlo dal bucket nella cartella `attachments/` o impostare regole di conservazione. Se annulli un caricamento, controlla il bucket perché il file potrebbe essere già arrivato.


## Assistenza

Puoi segnalare un problema su [GitHub Issues](https://github.com/MarMen1713013/ThunderBlaze/issues). Indica le versioni di Thunderbird e ThunderBlaze e il passaggio in cui si verifica il problema. Evita nomi di file, indirizzi, chiavi, password e link di download.

## Licenza

Dalla versione 0.3.0 ThunderBlaze è distribuita con licenza [GNU GPL versione 3 o successiva](LICENSE). Trovi il codice sorgente nella [pagina della tua versione](https://github.com/MarMen1713013/ThunderBlaze/releases). L’[avviso originale](NOTICE) accompagna il codice delle versioni precedenti distribuite con licenza MIT.
