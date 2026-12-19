# thunderblaze – Condivisione di allegati da Thunderbird con Backblaze B2

## 1. Obiettivo e prima consegna

Chi scrive una mail in Thunderbird deve poter scegliere un allegato, convertirlo in un link con FileLink e inviare il messaggio. Chi lo riceve deve poter aprire il link in un browser e scaricare il file fino alla scadenza, senza account Backblaze. Il mittente mantiene il proprio bucket privato. Se il caricamento fallisce, deve poter capire in quale passaggio è fallito e quali impostazioni controllare.

Realizzare **thunderblaze** come MailExtension open source, distribuita in formato XPI. L’integrazione nella finestra di composizione è un requisito di prodotto e l’API `cloudFile` offre il punto di ingresso per fornire l’URL direttamente a Thunderbird. La conversione parte quando Thunderbird la richiede per l’allegato scelto.

La prima consegna è un XPI con cui completare l’intero percorso su Fedora con un piccolo file di contenuto noto. La prova termina quando un destinatario esterno scarica dalla mail gli stessi byte e l’accesso allo stesso oggetto senza firma viene negato. Registrare separatamente versione di Thunderbird, prove eseguite e passaggi ancora da verificare. Multipart e gestione dei file grandi hanno un collaudo successivo (§ 8).

## 2. Contesto e stato attuale

Ambiente:
- Sistema operativo Fedora Linux.
- Thunderbird Desktop.
- Account Backblaze B2 già operativo.
- Bucket dedicato già creato.
- Application Key dedicata al bucket con permessi di lettura e scrittura.

Sono già state provate senza successo le seguenti estensioni:
- S3 FileLink Provider.
- MinIO Filelink.

Entrambe restituiscono un errore generico durante il caricamento degli allegati, senza informazioni diagnostiche sufficienti.

È stato invece eseguito con successo un caricamento tramite AWS CLI e comando `s3api put-object`, ottenendo ETag e VersionId validi.

Questa prova conferma la scrittura autenticata dalla CLI nell’ambiente del mittente. Restano da verificare la scrittura dal runtime di Thunderbird, la firma del GET e il download dal browser del destinatario. La causa degli errori delle due estensioni resta da accertare.

Non assumere che la regione sia necessariamente `eu-central-003`: deve essere configurabile.

## 3. Requisiti architetturali

Utilizzare preferibilmente:

- Thunderbird MailExtension/WebExtension API.
- API `cloudFile` per l'integrazione nativa FileLink.
- TypeScript.
- AWS SDK for JavaScript v3.
- `@aws-sdk/client-s3`.
- `@aws-sdk/s3-request-presigner`.
- `@aws-sdk/lib-storage` per gli upload multipart, se appropriato.
- esbuild o equivalente per il bundling.
- npm per la gestione delle dipendenze.
- Vitest o equivalente per i test.

Verificare preventivamente la compatibilità delle librerie con l'ambiente browser delle estensioni Thunderbird.

Registrare la versione di Thunderbird usata per il collaudo su Fedora. Scegliere Manifest V2 o V3 e dichiarare la versione minima in base alle API necessarie. Verificare installazione, upload e annullamento nel client scelto.

Non utilizzare:
- Server intermediari.
- Docker.
- VPS.
- Cloudflare Tunnel.
- Native Messaging.
- AWS CLI come dipendenza runtime.
- CDN per caricare librerie JavaScript.
- API esterne non necessarie.

Tutte le operazioni devono essere eseguite localmente dall'estensione, comunicando direttamente con Backblaze via HTTPS.

## 4. Configurazione dell'account FileLink

Implementare una pagina di configurazione integrata nelle impostazioni FileLink di Thunderbird.

Campi richiesti:

| Campo | Valore predefinito |
|---|---|
| Account name | Backblaze B2 |
| Endpoint | Configurabile |
| Region | Configurabile |
| Bucket name | Configurabile |
| Application Key ID | Configurabile |
| Application Key | Configurabile, campo password |
| Object prefix | attachments/ |
| Link expiration | 7 giorni |
| Addressing style | Path-style |
| Multipart threshold | 64 MiB |
| Multipart part size | 16 MiB |
| Parti multipart simultanee per file | 3 |
| Debug logging | Disabled |

L'endpoint deve accettare valori nel formato:

`https://s3.<region>.backblazeb2.com`

Prima di salvare, verificare che l’URL abbia schema HTTPS, host regionale Backblaze esatto e regione coerente, senza credenziali incorporate, porta personalizzata, percorso aggiuntivo, query o frammento. Ripetere il controllo prima di usare le credenziali. Validare anche scadenza, prefisso e parametri multipart.

Supportare più account FileLink indipendenti.

Non richiedere permessi di amministrazione generale dell'account Backblaze.

## 5. Compatibilità S3

Utilizzare la firma AWS Signature Version 4.

Configurare esplicitamente il client S3 verificando il supporto delle seguenti opzioni:

- endpoint personalizzato;
- region personalizzata;
- credentials;
- forcePathStyle;
- requestChecksumCalculation: WHEN_REQUIRED;
- responseChecksumValidation: WHEN_REQUIRED.

Le impostazioni relative ai checksum devono essere verificate rispetto alla versione dell'AWS SDK utilizzata.

Evitare operazioni, header, algoritmi di checksum e funzionalità specifiche di Amazon S3 non supportate da Backblaze.

Non utilizzare ACL pubbliche.

Supportare sia path-style sia virtual-hosted style, rendendo la scelta configurabile.

Prestare particolare attenzione alle differenze fra ambiente Node.js e ambiente browser, inclusi fetch, Blob, File, ArrayBuffer, Web Crypto e streaming.

Non implementare manualmente SigV4, salvo comprovata impossibilità di utilizzare librerie esistenti.

## 6. Gestione degli allegati

Quando Thunderbird richiede la conversione di un allegato in FileLink:

1. Ricevere il file attraverso l'API cloudFile.
2. Generare un identificativo UUID crittograficamente sicuro.
3. Costruire una object key univoca.
4. Caricare il file nel bucket privato.
5. Generare un URL GET prefirmato.
6. Restituire l'URL a Thunderbird attraverso l'API prevista.
7. Consentire a Thunderbird di inserire automaticamente il link nell'e-mail.

Esempio di object key:

`attachments/<UUID>/video.mp4`

Ogni allegato deve avere un identificativo indipendente, anche quando due file hanno lo stesso nome.

Preservare il nome originale del file e il relativo MIME type.

Gestire correttamente:
- Spazi.
- Caratteri Unicode.
- Caratteri speciali.
- File con nomi identici.
- Allegati multipli.
- Caricamenti contemporanei.
- File di grandi dimensioni.

Sanificare i nomi dei file e utilizzare correttamente l'encoding delle object key.

## 7. URL prefirmati

Il bucket deve rimanere completamente privato.

Generare URL prefirmati tramite AWS SDK v3 e GetObjectCommand.

La durata deve essere configurabile, entro i limiti supportati da Backblaze e SigV4.

Opzioni suggerite:
- 1 ora.
- 24 ore.
- 3 giorni.
- 7 giorni.

Validare il limite massimo di 604800 secondi.

L'URL deve consentire il download senza credenziali Backblaze e senza necessità di un account da parte del destinatario.

Verificare il supporto di Content-Disposition per preservare il nome originale durante il download.

Non generare URL pubblici permanenti.

Impostare `cloud_file.reuse_uploads` a `false` per ricevere un nuovo evento quando Thunderbird riutilizza un allegato in un altro messaggio. Restituire un URL appena firmato e verificare separatamente cosa accade riaprendo la stessa bozza. [API cloudFile](https://webextension-api.thunderbird.net/en/mv3/cloudFile.html)

Documentare che un URL prefirmato è un bearer link: chiunque lo possieda può utilizzarlo fino alla scadenza.

La validità deve essere calcolata dalla generazione dell'URL, non dall'invio dell'e-mail. Per una bozza rimasta aperta oltre la scadenza, documentare come rigenerare il link prima dell’invio e verificare la procedura nella versione supportata.

## 8. Upload multipart

Per file di dimensioni superiori alla soglia configurata, implementare upload multipart.

Requisiti:

- Evitare di caricare inutilmente l'intero file in RAM.
- Supportare la cancellazione del caricamento.
- Gestire errori di rete temporanei.
- Implementare retry limitati con exponential backoff.
- Evitare di lasciare upload multipart incompleti.
- Verificare i limiti sulle dimensioni delle parti.
- Limitare le parti in volo per file e il numero di trasferimenti contemporanei, così che più allegati rispettino il budget di memoria. Registrare dimensione dei file di prova, concorrenza e picco di memoria misurato in Thunderbird.
- Esporre lo stato di avanzamento, nei limiti consentiti dalle API Thunderbird.

Non dichiarare il supporto a file di grandi dimensioni senza aver verificato il consumo di memoria e il funzionamento effettivo del multipart.

## 9. Integrazione Thunderbird

Consultare la documentazione ufficiale dell'API cloudFile.

Implementare gli eventi pertinenti alla versione selezionata, inclusi:

- onAccountAdded.
- onAccountDeleted.
- onFileUpload.
- onFileUploadAbort.
- onFileDeleted.

Valutare anche la gestione della rinomina degli allegati.

Persistenza dei metadati associati agli upload:

- Account ID.
- File ID Thunderbird.
- Object key.
- Version ID Backblaze, quando disponibile.
- Nome originale.
- Dimensione.
- Timestamp di caricamento.
- Timestamp di scadenza.

Utilizzare una struttura dati compatibile con il riavvio di Thunderbird.

Alla rimozione di un account, eliminare configurazione e credenziali locali. Per gli oggetti già condivisi, conservare il file remoto fino alla pulizia prevista dal proprietario del bucket. La rimozione di un allegato da una bozza non basta a stabilire che il file possa essere eliminato. Limitare la pulizia esplicita a test o trasferimenti abbandonati identificati con certezza tramite account, bucket, object key e versione ove disponibile.

Considerare la natura versionata dei bucket Backblaze B2: cancellare un oggetto per nome non equivale necessariamente alla cancellazione definitiva di tutte le sue versioni.

Non eliminare oggetti che non appartengono all'estensione.

## 10. Sicurezza

Principi obbligatori:

- Bucket privato.
- HTTPS obbligatorio.
- Application Key con privilegi minimi e limitata al bucket.
- Nessuna credenziale hardcoded.
- Nessuna credenziale nel repository Git.
- Nessuna credenziale nei file di build.
- Nessuna credenziale nei log.
- Nessun URL prefirmato completo nei log.
- Nessuna telemetria.
- Nessun utilizzo di servizi esterni non autorizzati.
- Permessi WebExtension minimi.
- Content Security Policy restrittiva.

Limitare i permessi di rete ai domini Backblaze necessari. Validare l'endpoint per evitare che le credenziali vengano inviate accidentalmente a domini arbitrari.

Analizzare i meccanismi di archiviazione delle credenziali realmente disponibili nelle MailExtension Thunderbird.

Non assumere che browser.storage.local sia cifrato.

Per l’MVP, se manca un archivio protetto verificato, chiedere il segreto per la sessione e conservare su disco solo i parametri non segreti. Al riavvio indicare nella pagina account quando occorre reinserirlo.

Non implementare una cifratura puramente cosmetica con chiavi salvate insieme alle credenziali.

Documentare che l'utilizzo di HTTPS e della cifratura server-side non costituisce crittografia end-to-end degli allegati.

## 11. Diagnostica

La diagnostica è un requisito prioritario, considerando il malfunzionamento delle estensioni esistenti.

Implementare:
- Pulsante Test connection.
- Pulsante Test upload.
- Pulsante Test download.
- Pulsante Export diagnostic report.
- Logging con livelli DEBUG, INFO, WARN ed ERROR.

Per ogni comando mostrare che cosa è stato verificato. Una configurazione valida o una risposta HTTP dell’endpoint, da sole, non provano che la chiave possa scrivere e leggere nel bucket. Eseguire i test di upload e download con lo stesso client e lo stesso codice di firma usati dalla finestra di composizione.

Il test completo deve:

1. Verificare la configurazione.
2. Caricare un piccolo oggetto temporaneo con nome casuale.
3. Generare un URL prefirmato.
4. Scaricare l'oggetto senza autenticazione tramite header.
5. Verificare l'integrità del contenuto.
6. Eliminare l'oggetto di test e la relativa versione, se consentito.

Non utilizzare ListBuckets come requisito per considerare funzionante la connessione: una chiave limitata al singolo bucket potrebbe non avere tale autorizzazione.

Registrare, quando disponibili:
- HTTP status code.
- Codice di errore S3.
- Messaggio di errore.
- Request ID.
- Operazione richiesta.
- Regione.
- Endpoint.
- Addressing style.
- Fase del caricamento.
- Durata dell'operazione.

Mostrare il codice restituito dal servizio quando disponibile. Se il runtime segnala soltanto un errore di rete, indicare la fase e i controlli suggeriti senza attribuire una causa certa. Distinguere, quando osservabili:

- AccessDenied.
- SignatureDoesNotMatch.
- InvalidAccessKeyId.
- NoSuchBucket.
- InvalidRequest.
- Errori DNS.
- Errori TLS.
- Errori CORS.
- Errori di rete.
- Timeout.
- Errori di checksum.
- Errori di presigning.
- Errori di upload multipart.

Rimuovere dai report diagnostici credenziali, header Authorization, token, URL firmati completi ed eventuali dati personali.

Non limitarsi a restituire un generico errore di caricamento.

## 12. Lifecycle e scadenza dei file

Separare concettualmente:

- Scadenza dell'URL prefirmato.
- Permanenza dell'oggetto nel bucket.
- Eliminazione fisica delle versioni del file.

L'estensione non deve modificare automaticamente le Lifecycle Rules del bucket.

Documentare nel README la configurazione consigliata:

- Prefix: attachments/
- Days from uploading to hiding: 30
- Days from hiding to deleting: 1

Documentare anche la gestione degli upload multipart incompleti.

## 13. Struttura indicativa del repository

```text
thunderblaze/
├── src/
│   ├── background/
│   │   └── index.ts
│   ├── cloudfile/
│   │   ├── accounts.ts
│   │   ├── events.ts
│   │   └── uploads.ts
│   ├── storage/
│   │   ├── s3-client.ts
│   │   ├── upload.ts
│   │   ├── presign.ts
│   │   └── delete.ts
│   ├── config/
│   │   ├── settings.ts
│   │   └── validation.ts
│   ├── diagnostics/
│   │   ├── logger.ts
│   │   └── connection-test.ts
│   ├── management/
│   │   ├── index.html
│   │   ├── index.ts
│   │   └── styles.css
│   └── types/
├── tests/
│   ├── unit/
│   └── integration/
├── icons/
├── scripts/
├── manifest.json
├── package.json
├── package-lock.json
├── tsconfig.json
├── README.md
├── AGENTS.md
├── LICENSE
└── .gitignore
```

La struttura è indicativa: adattarla alle effettive esigenze del progetto mantenendo una chiara separazione delle responsabilità.

## 14. Test di accettazione

Implementare test automatici e una procedura di verifica manuale.

| ID | Test | Risultato atteso |
|---|---|---|
| T01 | Credenziali valide | Scrittura e lettura verificate sul bucket configurato |
| T02 | Credenziali errate | Errore diagnostico esplicito |
| T03 | Upload file di testo | File presente nel bucket |
| T04 | Upload MP4 | File presente e scaricabile |
| T05 | Download anonimo senza firma | Accesso negato |
| T06 | Download con URL prefirmato | Download riuscito |
| T07 | URL scaduto | Accesso negato |
| T08 | Due file con stesso nome | Object key differenti |
| T09 | Allegati multipli | Link indipendenti |
| T10 | File con nome Unicode | Download corretto |
| T11 | Upload multipart | Contenuto integro |
| T12 | Annullamento upload | Nessun multipart residuo, salvo errori documentati |
| T13 | Riavvio Thunderbird | Configurazione persistente, secondo la modalità scelta |
| T14 | Revoca Application Key | Errore esplicito |
| T15 | Ispezione dei log | Nessuna informazione riservata |
| T16 | Installazione XPI | Provider disponibile in Thunderbird |
| T17 | Invio a destinatario esterno | Download senza account Backblaze |
| T18 | Interruzione della rete | Retry o errore controllato |
| T19 | Più account FileLink | Configurazioni indipendenti |
| T20 | Riutilizzo allegato | Nessun riutilizzo automatico di URL scaduti |
| T21 | Bozza con link scaduto | Seguendo la procedura documentata il destinatario riceve un link valido |
| T22 | Rimozione da una bozza o eliminazione dell’account locale | Un link già inviato per lo stesso file continua a funzionare fino alla scadenza, con oggetto e chiave B2 ancora attivi |
| T23 | Errore di rete indistinto | Il report riporta fase e informazioni osservate senza assegnare una causa non verificata |

I test di integrazione su Backblaze reale devono essere opzionali e richiedere credenziali fornite tramite variabili d'ambiente.

Non eseguire operazioni distruttive su bucket o file preesistenti.

Non dichiarare superati test che non sono stati realmente eseguiti.

## 15. Build e distribuzione

Predisporre almeno i seguenti comandi npm:

```bash
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
npm run package
```

La procedura di packaging deve generare:

`dist/thunderblaze.xpi`

Il file XPI deve contenere tutte le dipendenze runtime necessarie.

Non deve richiedere Node.js o npm sulla macchina dell'utente finale.

Verificare la correttezza del manifest e della struttura dell'archivio.

Documentare l'installazione manuale e temporanea in Thunderbird, distinguendola dall'eventuale distribuzione pubblica attraverso il catalogo ufficiale.

Utilizzare licenza MIT, verificando la compatibilità delle dipendenze.

## 16. Documentazione di riferimento

Thunderbird cloudFile API:

https://webextension-api.thunderbird.net/en/mv3/cloudFile.html

Thunderbird WebExtension API:

https://webextension-api.thunderbird.net/en/mv3/

Backblaze S3-Compatible API:

https://www.backblaze.com/docs/cloud-storage-s3-compatible-api

Backblaze AWS SDK for JavaScript v3:

https://www.backblaze.com/docs/cloud-storage-use-the-aws-sdk-for-javascript-v3-with-backblaze-b2

AWS SDK JavaScript v3:

https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/

Consultare la documentazione aggiornata prima di implementare API e manifest.

## 17. Modalità operativa

Procedere autonomamente per fasi:

### Fase 1 – Analisi
- Ispezionare il repository esistente, se presente.
- Verificare la versione locale di Thunderbird.
- Verificare le API disponibili.
- Identificare incompatibilità browser/S3.
- Definire l'architettura.
- Creare AGENTS.md con i vincoli del progetto.

### Fase 2 – MVP
- Configurazione account.
- Client Backblaze S3.
- Test di connessione.
- Upload semplice con annullamento e messaggio esplicito per file sopra la soglia finché il multipart è in sviluppo.
- Generazione URL prefirmato.
- Download anonimo tramite URL.
- Integrazione cloudFile.
- Logging diagnostico.
- Prima build XPI. Collaudare T02, T03, T05, T06, T15, T16 e T17 dal client e dal browser esterno prima di dichiarare funzionante il percorso base.

### Fase 3 – Estensione delle funzionalità
- Upload multipart.
- Annullamento.
- Retry.
- Persistenza dei metadati.
- Gestione degli account.
- Miglioramento dell'interfaccia.
- Test automatici.

### Fase 4 – Verifica finale
- Eseguire lint, typecheck, test e build.
- Verificare la struttura XPI.
- Eseguire i test di integrazione disponibili.
- Documentare installazione e configurazione.
- Elencare eventuali limitazioni residue.

Dare priorità a un MVP realmente funzionante piuttosto che implementare tutte le funzionalità contemporaneamente.

Non interrompere il lavoro per decisioni architetturali minori: adottare soluzioni ragionevoli e documentarle.

Non richiedere né inserire credenziali reali nel codice.

## 18. Deliverable finali

Consegnare:

1. Codice sorgente completo.
2. Repository organizzato.
3. AGENTS.md.
4. README.md.
5. Licenza.
6. Test automatici.
7. Script di build e packaging.
8. File XPI installabile.
9. Procedura di configurazione Backblaze.
10. Report finale dei test effettivamente eseguiti.
11. Elenco delle limitazioni e delle verifiche ancora necessarie.

Il risultato finale deve essere un'estensione realmente utilizzabile, non un semplice esempio dimostrativo o uno scheletro di progetto.

Il report di consegna deve permettere di distinguere le verifiche automatiche dalle prove effettuate con Thunderbird, un bucket B2 privato e un destinatario esterno. Per ogni prova non eseguita indicare il prerequisito mancante.
