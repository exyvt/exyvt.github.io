# Deploy rule

Every time you change the site, publish it to all places in one go:

1. Run `scripts/deploy.sh "<short message>"`. It rebuilds `public/lynks.html`, commits and pushes `main` to `exyvt/site`, then syncs `public/` to `exyvt/exyvt.github.io` (GitHub Pages, `exyvt.hu.eu.org`).
2. Deploy the Freebuff preview site (`exyvt-machjg-preview.freebuff.site`) with the sites tool:

   - `action: "deploy"`, `siteId: "3bf4e456-d02d-4e49-a69d-a01154729a83"`, `environment: "preview"`, `manifestPath: "freebuff-site.json"`, a new `requestId`.
   - Then `action: "inspect"` with the same siteId and environment to check the new deploy time.

3. Report the live link and the preview link.

Never commit `.freebuff/` or `exyvt-site.zip`.
