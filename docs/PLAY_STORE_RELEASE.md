# Releasing ChitsManager on Google Play

The app is a Next.js web app that ships to Play as a **Trusted Web Activity (TWA)**: a thin
Android shell that opens your deployed site full-screen (no browser bar). The site is already a
PWA (manifest, maskable icons, service worker, offline page, mobile bottom navigation).

> Nothing below can be done from code alone: it needs your Supabase project, a deployed HTTPS
> domain, a signing key and your Play Console account.

## 1. Backend (Supabase)
1. Create a Supabase project; copy the URL, anon key and **service-role key**.
2. `DATABASE_URL` / `DIRECT_URL` from Project Settings -> Database; run `npx prisma db push`
   (or migrate) once.
3. **Auth -> Email Templates**: the app logs in with 6-digit codes, so **both** the
   *Confirm signup* and *Magic Link* templates must contain `{{ .Token }}`
   (e.g. `Your ChitsManager code is {{ .Token }}`). Signup uses Confirm signup, "Forgot password"
   uses Magic Link.
4. **Auth -> Providers -> Email**: enable; keep "Confirm email" on. Email OTP length 6.
5. **Auth -> SMTP**: configure your own SMTP (Resend/SES/Brevo). The built-in sender is limited to
   a few emails per hour and will break registration in production.
6. Optional: Auth -> Rate limits; Auth -> Password strength.

## 2. Deploy the web app (Vercel)
Set every variable from `.env.local.example` (except the Android ones for now), deploy, and note
your HTTPS domain. Set `NEXT_PUBLIC_SUPPORT_EMAIL` — it appears on the Privacy Policy, which Play
requires to be reachable at a public URL: `https://<domain>/privacy`.

## 3. Build the Android bundle
```bash
npm i -g @bubblewrap/cli
# edit twa-manifest.json: packageId, host (replace every CHANGE_ME)
bubblewrap init --manifest https://<domain>/manifest.webmanifest   # or reuse twa-manifest.json
bubblewrap build        # creates app-release-bundle.aab + prints the signing SHA-256
```
Back up `android.keystore` and its passwords somewhere safe — losing it means you can't update.

## 4. Verify the site <-> app link
In Vercel set `ANDROID_PACKAGE_NAME` and `ANDROID_SHA256_CERT_FINGERPRINTS` (comma separated: your
upload key **and** the Play App Signing key shown in Play Console -> Setup -> App signing), redeploy,
and confirm `https://<domain>/.well-known/assetlinks.json` lists them. Without this the app shows a
browser URL bar.

## 5. Play Console checklist
- Create app -> upload `app-release-bundle.aab` to **Internal testing** first.
- Store listing: name, short/full description, 512px icon (`public/icons/icon-512.png`),
  1024x500 feature graphic, >= 2 phone screenshots.
- **App content**: Privacy policy URL (`/privacy`); Data safety form (collects name, email, phone,
  user-entered financial records; encrypted in transit; user can request deletion); Target audience
  18+; Ads: none; Financial features: declare that it is a record-keeping tool, **not** a lending or
  payments app (no money moves through it).
- **Account deletion**: in-app (Account -> Delete account) and web URL `https://<domain>/account-deletion`.
- **Test account**: new personal accounts must run a closed test with 12+ testers for 14 days
  before production access. Provide a reviewer login (register one; codes arrive by email, so use an
  inbox the reviewers can read).
- Roll out to production after the closed test passes.

## 6. Local development and tests
```bash
cp .env.local.example .env.local   # fill in
npm install && npx prisma db push
npm test                           # unit + real-database workflow tests (needs DATABASE_URL)
npm run build && npm start         # then, with the mock auth server, `npm run test:e2e`
```
`npm run test:e2e` drives the real app in Chromium against `tests/e2e/mock-gotrue.mjs` (a fake
Supabase Auth) — 19 steps covering register -> verify -> password -> chits -> auction -> logout ->
forgot password -> login -> delete account.

## Database change in this release
`profiles."businessName"` (nullable text) was added. Run `npx prisma db push` against your Supabase database
before deploying. Existing accounts are asked for their chit name on their next login.
