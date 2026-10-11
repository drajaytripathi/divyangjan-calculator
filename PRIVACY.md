# Privacy Policy

**Divyangjan Disability Percentage Calculator** — the monetised edition
(application id `com.divyangjan.calculator.ad`), published by Vinyasvastha
Foundation.

_Last updated: 11 October 2026_

## The short version

- No ads. No analytics. No crash reporting. No tracking of any kind.
- Your calculation records never leave your device.
- The only thing stored on the internet is **a hashed device identifier and two
  timestamps**, kept in Google Firebase, and used for one purpose: to remember
  the date your free 45-day period started.
- Purchases are handled entirely by Google Play.

## What stays on your device

Every disability calculation, every saved case, and the gazette reference text
live only on your phone. The app works offline for all of this. Nothing you enter
is uploaded anywhere.

Whether these records are included in Android's Google backup depends on your
device settings and the app's backup configuration: cases are stored in the app's
files directory. The app does not add any special backup rule to include or
exclude them, so they follow the device default (`android:allowBackup` is on).
Disabling backup for the app in your device's Settings keeps cases off Google's
backup servers entirely.

## What is stored in Google Firebase

So that the 45-day free period cannot be reset by reinstalling the app, the app
records when your device first ran it, in a Cloud Firestore database:

- **A device identifier** — the SHA-256 hash, in hexadecimal, of your device's
  `ANDROID_ID`. The raw ID is never sent or stored.
- **Two timestamps** — the first-seen date (set once, never changes) and a
  last-seen date (refreshed on each check).

No name, no email, no Google account, no location, and none of your calculation
content is stored. Nothing else is written to the database.

The app reads the server's clock on the first launch to set the start date, so a
changed phone clock cannot extend the free period. When the app has no internet
connection it keeps working from the last confirmed date and re-checks quietly,
at most once a day, the next time a connection is available.

Firebase **App Check** is enabled so that only the genuine app can read or write
this one record; the database rules reject every other request.

## Purchases

The one-time unlock is sold as an in-app product through **Google Play**.
Payment, refunds and the record of purchase are handled by Google under
[Google Play's terms](https://play.google.com/intl/en_in/about/play-terms/) and
[privacy policy](https://policies.google.com/privacy). The app does not see your
payment details.

## Children

The app is intended for qualified medical professionals who serve on disability
assessment boards. It is not directed at children.

## Contact

Vinyasvastha Foundation — **vinyasvastha06@gmail.com**

## Changes

If this policy changes, the updated version will be published with the app and on
the Play Store listing. Continued use after an update means you accept the
revised policy.
