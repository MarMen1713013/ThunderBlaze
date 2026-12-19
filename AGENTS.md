# thunderblaze

Sorgenti e test riguardano il provider FileLink per Thunderbird Desktop. Il README è una guida per chi installa e usa l’estensione.

Usare unicamente endpoint HTTPS regionali di Backblaze e chiavi limitate al bucket. Mantenere il segreto in memoria. Usare credenziali sintetiche nei test. Evitare URL firmati completi, segreti e nomi di allegati nei log.

Verificare le modifiche con npm run typecheck, npm test e npm run package. Registrare separatamente il risultato del collaudo manuale in Thunderbird con B2.
