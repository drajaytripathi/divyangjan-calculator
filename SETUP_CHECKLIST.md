# Play Store Setup Checklist

Everything you must do in the Firebase and Play consoles, in order, before the
monetised (`ad`) APK will build and publish. All the values below are taken from
this project.

| Value | Where it comes from |
|---|---|
| Monetised package name | `com.divyangjan.calculator.ad` |
| Personal package name | `com.divyangjan.calculator.test` (unchanged) |
| In-app product id | `full_unlock` |
| Firestore collection | `installs/{sha256(ANDROID_ID)}` |
| Trial length | 45 days |

## Fingerprints you will need

Register these in Firebase so Play Integrity and App Check accept your builds.

**Debug (for testing on this machine):**

- SHA-1: `4A:28:6B:3F:BF:FF:B4:04:61:28:1D:92:92:1C:DA:CF:21:5E:17:5C`
- SHA-256: `A0:E7:CD:DE:26:04:7F:A1:E5:49:FC:00:93:F9:8A:19:4E:53:80:47:20:19:7E:A2:E1:C4:49:E1:9D:B2:3D:D6`

To read them yourself (debug keystore):

```
keytool -list -v -keystore "%USERPROFILE%\.android\debug.keystore" ^
  -storepass android -alias androiddebugkey
```

For the **release** build you upload to Play, register the SHA-1 and SHA-256 of
your **upload/app-signing key** (Play Console → Setup → App signing). Get the
upload-key fingerprints from your release keystore with the same `keytool`
command.

---

## A. Firebase project

1. Go to <https://console.firebase.google.com> → **Add project**. Give it a name
   (e.g. "Divyangjan Calculator"). Enable/disable Google Analytics as you prefer
   — the app uses neither Analytics nor Crashlytics.
2. In the project, click **Add app → Android**.
3. **Android package name:** enter exactly `com.divyangjan.calculator.ad`.
4. **App nickname:** anything (e.g. "Divyangjan Calculator (Play)").
5. **Debug signing certificate SHA-1:** paste the debug SHA-1 above.
6. Register the app. Download the generated **`google-services.json`**.
7. **Place the file here:**
   `C:\Users\draja\Documents\divyangjan-calculator\android\app\google-services.json`
   (It is already in `.gitignore`; never commit it.)

## B. Firestore database

8. Build → **Firestore Database** → **Create database** → start in
   **production mode** → choose a region near your users (e.g. `asia-south1`).
9. Open the **Rules** tab and paste the entire contents of
   [`firestore.rules`](firestore.rules) from this repo, then **Publish**.
10. Create the collection is not required — the app creates `installs/{hash}`
    documents on first launch. Do not create documents by hand.

## C. App Check (protects the database)

11. Build → **App Check** → **Get started**.
12. Under **Play Integrity**, tap **Register**, and add the SHA-256 of every key
    you build with (debug SHA-256 above, plus your release upload/app-signing
    SHA-256 once you have it).
13. Go to the **APIs** tab, find **Cloud Firestore**, and click **Enforce**.
    (Until enforcement is on, the rules still apply but App Check is optional.)

## D. Google Play — the in-app product

14. Play Console → your app → **Monetize with Play** → **In-app products** →
    **Create product**.
15. **Product ID:** `full_unlock` (must match exactly — it is hard-coded in the
    app's `Billing.java`).
16. **Name / description:** e.g. "Full unlock" / "One-time purchase. Unlocks the
    full calculator for ever."
17. **Price:** set your price in the console. The app reads whatever price Play
    returns and shows that — no amount is hard-coded in the app.
18. **Activate** the product.

## E. Licence testers (so you don't pay to test)

19. Play Console → **Setup → Licence testing**. Add the Google accounts you use
    for testing as **licence testers** with a response that grants purchases.
    Testers can then "buy" without a real charge.

## F. Internal testing track

20. Upload the release-signed `ad` AAB/APK to an **internal testing** track and
    add testers. Real purchases, pending payments, promo codes and Play Integrity
    only work on a build distributed through a Play track — not a side-loaded
    debug build.
21. On the internal-testing build, verify: trial countdown, read-only after day
    45, purchase → full unlock, restore on reinstall, refund → back to read-only.

## G. Promo codes (free unlocks for colleagues)

22. Play Console → **Monetize with Play → Promo codes**. Create promo codes for
    `full_unlock`. Redeeming one is an ordinary purchase, so the app picks it up
    the next time it comes to the foreground. No code exists inside the app.

## H. Data safety form (must match PRIVACY.md)

Answer the Data safety form to match [`PRIVACY.md`](PRIVACY.md):

- **Data collected:** *Device or other IDs* — a hashed device identifier.
  **Not** linked to the user's identity; used for *App functionality*.
- **Data collected:** *App activity / other* — no. Only the two timestamps
  above are stored, alongside that ID, for app functionality.
- **Data shared:** No data is shared with third parties (purchases are processed
  by Google Play under its own policy; the app transmits nothing else).
- **Data encrypted in transit:** Yes (TLS, to Firebase/Play).
- **Users can request data deletion:** The record holds no personal data; the app
  stores all calculation records locally and they can be deleted from the device.
- **Data collection is optional?** No — it is required to remember the trial
  start date; the app explains this on first run.

## I. After the file is in place

Once `google-services.json` is at the path in step 7, tell the build to proceed:

```
cd C:\Users\draja\Documents\divyangjan-calculator\android
gradlew assembleAdDebug      # or assembleAdRelease for the upload build
```

The personal (`basic`) build never needs this file and builds without it.
