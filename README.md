# <img src="public/icons/thunderblaze.svg" width="48" height="48" alt="" align="absmiddle"> thunderblaze

**dev** [![Build dev](https://github.com/MarMen1713013/ThunderBlaze/actions/workflows/build.yml/badge.svg?branch=dev&event=push)](https://github.com/MarMen1713013/ThunderBlaze/actions/workflows/build.yml?query=branch%3Adev+event%3Apush)
· **master** [![Build master](https://github.com/MarMen1713013/ThunderBlaze/actions/workflows/build.yml/badge.svg?branch=master&event=push)](https://github.com/MarMen1713013/ThunderBlaze/actions/workflows/build.yml?query=branch%3Amaster+event%3Apush)

Estensione FileLink per condividere allegati da Thunderbird Desktop attraverso un bucket privato Backblaze B2. La versione 0.1.0 gestisce un upload semplice fino a 64 MiB per allegato. La regione viene letta dall’endpoint del bucket. Chi riceve il messaggio apre il link nel browser.

## Installazione e prima prova

1. Aprire **Componenti aggiuntivi e temi** in Thunderbird. Dal menu con l’ingranaggio scegliere **Installa componente aggiuntivo da file** e selezionare `dist/thunderblaze.xpi`.
2. Nelle impostazioni di composizione, aprire la sezione allegati/FileLink e aggiungere un account **thunderblaze**. Inserire l’endpoint S3 riportato nella pagina del bucket B2, il nome del bucket privato e una Application Key limitata a quel bucket con accesso in lettura e scrittura. Selezionare la durata e premere **Salva e attiva**. Questo pulsante convalida i campi. La prima richiesta a B2 avviene durante l’upload.
3. Allegare un piccolo PDF di prova a un nuovo messaggio, scegliere la conversione in FileLink tramite thunderblaze e inviare il messaggio a un secondo indirizzo.
4. Aprire il link del messaggio ricevuto in una finestra privata. Confrontare i byte del file scaricato con quelli dell’originale, per esempio con `sha256sum`. Per controllare la privacy del bucket, aprire in una nuova finestra privata lo stesso URL rimuovendo tutta la parte dal carattere `?` in poi. Il download deve essere negato.
5. Riavviare Thunderbird e riaprire le impostazioni dell’account. I parametri restano salvati nel profilo e occorre reinserire il segreto per riprendere gli upload.

Chi possiede il link può scaricare il file fino alla scadenza, calcolata dalla generazione. Per una bozza vecchia, rimuovere l’allegato FileLink e riconvertire il file originale prima dell’invio. Il file rimane nel bucket anche dopo la scadenza. La gestione delle regole di conservazione spetta al proprietario. Anche un upload annullato mentre B2 ha già ricevuto il file può lasciare un oggetto nel prefisso `attachments/`. Il traffico usa HTTPS e il contenuto è leggibile dal servizio di storage.

## Sviluppo e pacchetto

Su Fedora, dalla radice di questo repository, con Node.js 22, npm e Python 3 disponibili:

```sh
npm ci
npm run typecheck
npm test
npm run package
```

Il pacchetto locale è `dist/thunderblaze.xpi`. Per lo sviluppo si può anche caricare temporaneamente `dist/addon/manifest.json` dagli strumenti di debug dei componenti aggiuntivi. Il destinatario e il mittente non devono installare strumenti di sviluppo.

Ogni push su `dev` o `master` esegue il controllo TypeScript, i test e la build. L’artefatto **thunderblaze** della singola esecuzione contiene l’estensione e il checksum SHA-256.

Per pubblicare una versione, aggiornare la versione del pacchetto e del manifest, portare il commit su `master` e inviare il relativo tag (per esempio `v0.1.0`). Il workflow accetta anche tag inviati dopo il push del ramo. Verifica che il commit sia nella storia di `master`, ricompila dal tag e allega `thunderblaze.xpi` e `thunderblaze.xpi.sha256` alla [GitHub Release](https://github.com/MarMen1713013/ThunderBlaze/releases).

Per avviare una build manuale, aprire **Actions → Build → Run workflow** e scegliere il ramo. Se un tag è già su GitHub e la release manca, aprire **Actions → Release → Run workflow**, scegliere `master` e inserire il tag esistente. La build userà il commit del tag. Per avere i comandi manuali, i workflow aggiornati devono essere presenti sul ramo predefinito di GitHub.

La pagina di configurazione usa HTML e TypeScript. Il processo di background riceve gli eventi FileLink e conserva la chiave segreta in memoria durante la sessione. Manifest V2 consente una pagina di background persistente. Il manifest dichiara Thunderbird Desktop 115 come minimo di progetto, da confermare nel collaudo. Il client effettua PUT tramite fetch e firma PUT e GET con la libreria SigV4 di Smithy. Il primo rilascio usa indirizzi path-style e carica in memoria un allegato per trasferimento. Multipart, retry automatici e report diagnostici esportabili sono sviluppi successivi.

## Stato della verifica

I test locali eseguono il bundle destinato a Thunderbird con rete ed eventi FileLink simulati. Controllano i byte inviati, confrontano le firme con valori ottenuti indipendentemente da botocore, verificano l’isolamento degli account, il riavvio, gli errori, la convalida, gli omonimi e l’annullamento. Il collaudo con Thunderbird e B2 reale descritto sopra è ancora da eseguire.

La specifica estesa è in [docs/requisiti.md](docs/requisiti.md). Riferimenti tecnici: [API FileLink](https://webextension-api.thunderbird.net/en/mv2/cloudFile.html) e [API S3 di B2](https://www.backblaze.com/docs/cloud-storage-s3-compatible-api).
