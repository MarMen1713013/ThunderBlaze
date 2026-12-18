# thunderblaze

Sorgenti e test riguardano il provider FileLink per Thunderbird Desktop. I requisiti di lungo periodo sono in docs/requisiti.md. Il README descrive il perimetro del rilascio attuale.

Usare unicamente endpoint HTTPS regionali di Backblaze e chiavi limitate al bucket. Mantenere il segreto in memoria. Usare credenziali sintetiche nei test. Evitare URL firmati completi, segreti e nomi di allegati nei log.

Verificare le modifiche con npm run typecheck, npm test e npm run package. Registrare separatamente il risultato del collaudo manuale in Thunderbird con B2.
