# Build ThunderBlaze for Thunderbird

Use Linux x86-64, Node.js 22 with npm, and Python 3 with zlib. Extract the source archive and open a terminal in the directory containing package.json. Run these commands in order.

```sh
npm ci
npm run typecheck
npm test
npm run package
```

The install step downloads the dependencies pinned in package-lock.json. The tests use synthetic credentials, no network and a simulated Thunderbird extension environment. No Backblaze account is needed to compile the extension or run these tests.

The resulting file is `dist/thunderblaze.xpi`. The build script copies the public files and license, bundles the TypeScript entry points with esbuild, and collects third-party license notices. The packaging script uses fixed timestamps and permissions. If compression differs between zlib versions, compare the extracted contents. Running `npm run store` additionally creates the source archive and SHA-256 checksums.
