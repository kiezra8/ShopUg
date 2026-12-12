# ShopUg — Releasing to Google Play and the App Store

The apps are built with Capacitor. They bundle the exported website (`out/`), so screens open
straight from the phone. Products, orders and chat still load live from Supabase.

| | Android | iPhone |
|---|---|---|
| App ID | `com.shopug.myapp` | `ug.shopug.app` |
| Project folder | `android/` | `ios/` |
| Version | `versionName` / `versionCode` in `android/app/build.gradle` | Marketing Version / Build in Xcode |

## 1. One-time Supabase setup (required)

1. **Account deletion**: run `supabase/migrations/20261204000008_delete_own_account.sql` in
   Supabase → SQL Editor. Both stores require in-app account deletion.
2. **Google sign-in inside the app**: Supabase → Authentication → URL Configuration → Redirect URLs →
   add `ug.shopug.app://**`.
3. **Voice search in local languages**: redeploy the AI function and make sure its key is set:
   ```
   npx supabase functions deploy ai --project-ref <ref>
   npx supabase secrets set GEMINI_API_KEY=<key> --project-ref <ref>
   ```
   Without this, voice search falls back to the browser's speech engine (English/Swahili only).
4. **Privacy policy URL** for both store listings: `https://<your-domain>/privacy`
   (deploy the website first so the page is live).

## 2. Every release

```
npm run app:sync          # builds the website and copies it into android/ and ios/
```
Raise the version each time: `versionCode` +1 (Android) and the Build number +1 (iOS).

## 3. Google Play (Windows is fine)

**Already done on this PC:** Java 21 and the Android SDK are installed in
`%LOCALAPPDATA%\ShopUgBuild`, the upload key exists (`android/shopug-upload.jks` + `android/keystore.properties`,
backed up in `Documents\ShopUg-signing-key-BACKUP`), and the first signed bundle is built:
`android/app/build/outputs/bundle/release/app-release.aab` (version 1.0.0, versionCode 1).
Listing graphics are in `store/`: icon `play-icon-512.png`, `feature-graphic-1024x500.png`, `screenshots/`.

Rebuild a release (Git Bash):
```
export JAVA_HOME="$LOCALAPPDATA/ShopUgBuild/jdk/jdk-21.0.13.1+2" ANDROID_HOME="$LOCALAPPDATA/ShopUgBuild/sdk"
npm run app:aab
```
Raise `versionCode` by 1 in `android/app/build.gradle` before every new upload.

Publishing (needs your Google account):
1. [play.google.com/console](https://play.google.com/console) → developer account (US$25 once, identity verification).
2. Create app → name **ShopUg**, default language English, App, Free.
3. Testing → **Closed testing** → create a track, upload `app-release.aab`, add testers' emails.
   New personal developer accounts must run a closed test with at least 12 testers for 14 days before
   Production is unlocked. Organisation accounts can go straight to Production.
4. App content: Privacy policy `https://<your-domain>/privacy`, Ads: No, App access: give a test login,
   Content rating questionnaire, Target audience 18+, Data safety (section 5),
   Account deletion URL `https://<your-domain>/privacy`, Government app: No, Financial features: none.
5. Main store listing: text from section 6, icon, feature graphic, screenshots from `store/`.
6. Google sign-in: Play Console → Test and release → App integrity → copy the **App signing key SHA-1**,
   and add an Android OAuth client in Google Cloud Console (package `com.shopug.myapp` + that SHA-1).
   Upload key SHA-1 (for local test builds): `AD:51:E9:05:AA:F3:14:32:BD:C8:ED:35:5B:A3:CA:B5:61:B4:A2:92`.
7. Send for review. First reviews usually take a few days.

## 4. Apple App Store (needs a Mac)

Needs: a Mac with Xcode 16+, an Apple Developer account (US$99/year).

1. On the Mac: `npm install && npm run app:ios` (opens Xcode).
2. Xcode → App target → Signing & Capabilities → choose your Team (Bundle ID `ug.shopug.app`).
3. Test on an iPhone: plug it in, pick it as the run destination, press Run.
4. Product → Archive → Distribute App → App Store Connect → Upload.
5. App Store Connect → My Apps → + New App (Bundle ID `ug.shopug.app`), fill the listing below, add
   screenshots (6.9" and 6.5" iPhone), privacy policy URL, App Privacy answers (section 5), then submit.
6. In "Notes for review", give Apple a test login (email + password) so they can try ordering and chat.

## 5. Privacy answers (Data safety / App Privacy)

Collected and linked to the user, not used for tracking, not sold:
- Name, email, phone number — account and delivery
- Physical address / approximate location — delivery
- Precise location — during deliveries only (riders while delivering; customers while their order is on its way,
  can be switched off). Foreground only, never in the background.
- Purchase history — orders
- Messages, audio (voice notes), photos — customer support
- Audio for voice search — sent to Google Gemini / Sunbird AI for transcription, not stored

Data is encrypted in transit. Users can delete their account in the app (Account → Delete my account).

## 6. Store listing text

**App name:** ShopUg
**Subtitle / short description (80 chars):** Shop authentic Made in Uganda products — pay with Mobile Money.
**Category:** Shopping

**Full description:**
> ShopUg is the marketplace for genuine Ugandan products. Buy coffee, honey, kitenge fashion, crafts,
> shoes, bags, beauty products and more — straight from local farmers, artisans and manufacturers.
>
> • Search in English, Luganda, Swahili, Runyankore, Acholi and other Ugandan languages — or just speak
> • Pay with MTN Mobile Money, Airtel Money, card or cash on delivery
> • Track your boda delivery live on the map
> • Chat with ShopUg support, including voice notes
> • Use the whole app in your own language
>
> Every product is verified as Made in Uganda.

**Keywords (iOS, 100 chars):** uganda,shopping,kampala,mobile money,coffee,kitenge,crafts,luganda,made in uganda,market

## 7. shopug.app and Google Search

The site is built for **https://shopug.app** (set in `src/lib/site.ts`). Already in place:
- `https://shopug.app/sitemap.xml` — home, categories, every product page (with photos), refreshed on every deploy
- `https://shopug.app/robots.txt` — points Google to the sitemap; private screens are excluded
- Every product is a pre-built page at `/products/<name>` with its title, description, price, photos and
  Google product data (price in UGX, stock, rating, breadcrumbs) in the HTML
- Canonical links to shopug.app on every page; the `*.pages.dev` addresses are marked "noindex"

**Google Search Console (one time, ~5 minutes):**
1. Open [search.google.com/search-console](https://search.google.com/search-console) and sign in with the
   Google account that should own the site.
2. **Add property** → choose **Domain** → type `shopug.app` → Continue.
3. Google shows a TXT record. Because shopug.app is on Cloudflare, click **"Start verification"** with
   Cloudflare (it adds the record for you). If you're not offered that: Cloudflare → shopug.app → DNS →
   Add record → Type `TXT`, Name `@`, Content = the `google-site-verification=…` text → Save → back in
   Google click **Verify** (it can take a few minutes).
4. Left menu → **Sitemaps** → enter `sitemap.xml` → **Submit**. Status should say "Success" with ~27 pages.
5. **URL inspection** (top bar) → `https://shopug.app/` → **Request indexing**. Do the same for 2–3 key products.
6. Over the next days, check **Pages** (what's indexed) and **Enhancements → Products / Breadcrumbs** for errors.

**Cloudflare, also recommended:**
- Workers & Pages → shopug → Custom domains → add `www.shopug.app` too. Then Rules → Redirect Rules →
  "Redirect from WWW to root" template, so everyone lands on `https://shopug.app`.
- Email → Email Routing → create `support@shopug.app` forwarding to your Gmail, then in the Pages project
  Settings → Variables add `NEXT_PUBLIC_SUPPORT_EMAIL` = `support@shopug.app` and redeploy.

**Supabase** → Authentication → URL Configuration: Site URL `https://shopug.app`; Redirect URLs add
`https://shopug.app/**` (keep `ug.shopug.app://**` for the phone app).

**New products:** they appear on the site immediately at `/product?slug=…`; their pre-built page and sitemap
entry are created on the next deploy (any push to `main`, or Cloudflare → Deployments → Retry deployment).

**Google Business Profile** (Google Maps / "near me"): [business.google.com](https://business.google.com) →
add ShopUg, category "Online store", website `https://shopug.app`.
