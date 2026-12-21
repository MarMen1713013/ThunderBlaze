# ThunderBlaze reviewer notes

The source archive includes build instructions in store/BUILD.md. No network service is necessary for the automated tests after dependency installation. They use synthetic accounts and a mock S3 endpoint. The bundled JavaScript is built from TypeScript with esbuild. The extension includes zip.js for local AES ZIP creation and Smithy for S3 request signing. All executable code is packaged locally.

## Manual verification

1. Install the XPI in a test Thunderbird Desktop profile. Under Settings → Composition → Attachments, add ThunderBlaze.
2. Use a disposable private Backblaze B2 bucket and a read/write key restricted to it. Enter the regional HTTPS S3 endpoint, bucket, key ID and secret. Set the default expiry to one day and select Salva e attiva.
3. Attach a synthetic file to a draft and convert it with ThunderBlaze. Select one hour and leave the password fields empty. Click Carica. Check that the download matches the original and that access without the query string is denied.
4. Convert a second file. Confirm that the default is still one day. Enter the same test password in both fields and click Carica. Extract the downloaded ZIP using an AES-compatible reader and compare the file bytes. Confirm the password is absent from the message.
5. Convert a synthetic file larger than 64 MiB. After clicking Carica, check that the same window shows progress, elapsed time, speed and estimated time remaining. Click Nascondi and verify the upload continues. Check the compose toolbar badge and click ThunderBlaze for details. Start a second transfer, click Annulla caricamento and check the bucket for unfinished parts. Remove test files and revoke the test key when finished.
6. Restart Thunderbird. Confirm that uploading requires the secret again.

## Permissions

- storage saves the non-secret FileLink account settings.
- Access to HTTPS hosts under backblazeb2.com supports user-selected regions. The extension validates the regional S3 hostname before signing.
- webRequest and webRequestBlocking let the extension reject redirects for its active PUT requests. These requests use XMLHttpRequest for upload progress. Other requests use fetch with redirect rejection. The listener is restricted to HTTPS requests under backblazeb2.com and matches only active upload URLs.
- compose_action shows a per-tab badge and a progress popup. The extension does not request access to mail folders or message bodies.
