# ShopUg — Google Play submission pack

Everything to fill in Play Console (play.google.com/console → ShopUg), in the order the Console asks.
Copy the text in the grey boxes exactly.

---

## 1. Files to upload

| What | File | Where in Play Console |
|---|---|---|
| App bundle | Newest `app-release.aab` from **github.com/kiezra8/ShopUg/releases** (currently **android-v1.0.5**) | Test and release → Testing / Production → Create new release |
| App icon (512×512) | `store/play-icon-512.png` | Grow → Store presence → Main store listing → Graphics |
| Feature graphic (1024×500) | `store/feature-graphic-1024x500.png` | same page |
| Phone screenshots (4, 1080×1920) | `store/screenshots-phone/` → `1-home.png`, `2-categories.png`, `3-food.png`, `4-product.png` | same page → **Phone** screenshots |
| 7-inch tablet screenshots (4, 1200×2134) | `store/screenshots-tablet-7inch/` (same 4 names) | same page → **7-inch tablet** screenshots |
| 10-inch tablet screenshots (4, 1600×2560) | `store/screenshots-tablet-10inch/` (same 4 names) | same page → **10-inch tablet** screenshots |

Every upload needs a higher version than the last. Always take the newest release on GitHub.

---

## 2. Main store listing

**App name** (max 30)
```
ShopUg - Made in Uganda
```

**Short description** (max 80)
```
Buy authentic Made in Uganda products. Pay with Mobile Money. Live delivery.
```

**Full description** (max 4000)
```
ShopUg is the marketplace for genuine Ugandan products. Buy coffee, honey, kitenge fashion, crafts, shoes, bags, beauty products, home goods and farm produce — straight from local farmers, artisans and manufacturers.

WHY SHOPUG
• Every product is verified as Made in Uganda
• Pay with MTN Mobile Money, Airtel Money, card or cash on delivery
• Track your boda rider live on the map, from pickup to your door
• Chat with ShopUg support, including voice notes
• Search in English, Luganda, Swahili, Runyankore, Acholi and other Ugandan languages — or just speak
• Use the whole app in your own language
• Wholesale prices for bulk orders

HOW IT WORKS
1. Browse categories or search for what you need
2. Add to cart and place your order
3. Pay with Mobile Money — your order is confirmed instantly in chat
4. Follow your delivery live and receive it at your door

Buy Ugandan, build Uganda. 🇺🇬
```

| Field | Value |
|---|---|
| App category | **Shopping** |
| Tags | Shopping, Marketplace, E-commerce (pick what the Console offers) |
| Email address | your support email (e.g. support@shopug.app once Email Routing is set up, or your Gmail) |
| Phone (optional) | your support number |
| Website | `https://shopug.app` |

---

## 3. App content (Policy and programs → App content)

Each item must show a green tick before you can publish.

| Section | Answer |
|---|---|
| **Privacy policy** | `https://shopug.app/privacy` |
| **Ads** | **No**, my app does not contain ads |
| **App access** | **All or some functionality is restricted** → Add instructions (see below) |
| **Content rating** | Fill in the questionnaire (see section 4) |
| **Target audience and content** | **18 and over** only. "Appeals to children": No |
| **News apps** | No |
| **Data safety** | See section 5 |
| **Government apps** | No |
| **Financial features** | **My app doesn't provide any financial features** (you sell goods; Mobile Money is only how customers pay) |
| **Health apps** | No health features |
| **Advertising ID** | **No**, the app does not use an advertising ID |
| **Account deletion** | Users can create accounts → deletion in the app: **Account → Delete my account**. Web link: `https://shopug.app/privacy` |

**App access: instructions for Google's reviewer.** First create a customer account in the app yourself (e.g. `playreview@shopug.app` or a spare Gmail, with a password), then enter:
```
Name: Test customer
Username/email: <the test account email>
Password: <the test account password>
Instructions: Sign in from the Account tab (Sign in). Browse products, add one to the cart and place an order to see payment instructions in Chat. Voice search is the microphone in the search bar. Live delivery tracking appears on the order's Track page once a rider is assigned.
```

---

## 4. Content rating questionnaire

| Question | Answer |
|---|---|
| Email for rating | your email |
| Category | **All other app types** |
| Violence, fear, sexual content, crude humour, gambling | **No** to all |
| Controlled substances (drugs, alcohol, tobacco) | **No** (no such products are sold; change this if you ever sell alcohol) |
| Language / profanity | **No** |
| Do users interact or exchange content? | **Yes**: users can chat with ShopUg support (text and voice notes) |
| Does the app share the user's current location with other users? | **Yes**: during a delivery the customer and the rider see each other's location |
| Does the app allow purchases of digital goods? | **No** (only physical goods) |
| Is the app a web browser or search engine? | No |

Expected result: roughly **PEGI 3 / Everyone**, with "Users interact" and "Shares location" notes. That's fine.

---

## 5. Data safety form

**Overview questions**
| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** |
| Do you provide a way for users to request that their data be deleted? | **Yes** |

**Data collected.** For every type below: Collected **Yes** · Shared **No** (service providers such as Supabase and Google AI process data on your behalf, which Google does not count as "sharing") · Processed ephemerally **No** unless noted.

| Data type | Required or optional | Purposes |
|---|---|---|
| Personal info → **Name** | Required | App functionality, Account management |
| Personal info → **Email address** | Required | App functionality, Account management |
| Personal info → **Phone number** | Optional | App functionality (delivery, Mobile Money) |
| Personal info → **User IDs** | Required | App functionality, Account management |
| Location → **Approximate location** | Optional | App functionality (delivery) |
| Location → **Precise location** | Optional | App functionality (delivery and live tracking) |
| Financial info → **Purchase history** | Required | App functionality |
| Financial info → **Other financial info** (Mobile Money transaction ID) | Optional | App functionality |
| Messages → **Other in-app messages** | Optional | App functionality (customer support) |
| Audio → **Voice or sound recordings** | Optional | App functionality (voice notes, voice search). Voice-search audio: **Processed ephemerally: Yes** |
| App activity → **App interactions** | Optional | Personalization (only after the cookie consent is accepted) |
| App activity → **In-app search history** | Optional | App functionality, Personalization |

**Not collected:** photos/videos, contacts, calendar, files, health, web browsing, device or other IDs, crash logs, diagnostics.

---

## 6. Store settings

| Field | Value |
|---|---|
| App or game | App |
| Free or paid | **Free** |
| Countries / regions | **Uganda** (add Kenya, Rwanda, Tanzania etc. if you deliver there) |
| Contains ads | No |

---

## 7. Releasing

1. **Internal testing** (no review, live within minutes): Test and release → Testing → Internal testing → Create new release → upload the `.aab` → Release name `1.0.5` → Release notes:
   ```
   <en-US>
   First release of ShopUg: shop Made in Uganda products, pay with Mobile Money and track your delivery live.
   </en-US>
   ```
   → Next → Save → **Start rollout**. Testers: Testers tab → email list → copy the join link.
2. **Closed testing** (required first for *personal* developer accounts created after Nov 2023): create a closed track → same `.aab` → add **at least 12 testers** → they must stay opted in for **14 days**. Then Dashboard → **Apply for production**.
3. **Production**: Production → Create new release → newest `.aab` → **Send for review**. Usually 1–7 days for a new app.

---

## 8. After the first upload

- **Google sign-in in the app:** Test and release → **App integrity** → App signing → copy the **SHA-1** → Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → **Android** → package `com.shopug.myapp` + that SHA-1.
- **Supabase** → Authentication → URL Configuration → Redirect URLs: `ug.shopug.app://**` and `https://shopug.app/**`.
- Add your Play Store link to `https://shopug.app` and your social pages once the app is public.
