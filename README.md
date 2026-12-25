# Daily Journal

A private journal built with Next.js. Entries are encrypted in the browser and never reach the server.

## Run it

```
npm install
npm run dev
```

Open http://localhost:3000. No settings are needed for the free app.

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks types |
| `npm test` | Unit tests |
| `npm run test:e2e` | Builds, then tests in Chrome against a fake Stripe server |

## How privacy works

- A random key encrypts every entry (AES-256-GCM). The passphrase encrypts that key (PBKDF2, 600,000 rounds).
- Encrypted entries are kept in the browser's IndexedDB. There are no accounts, analytics or outside scripts.
- A lost passphrase cannot be reset. Clearing site data deletes the journal unless there is a backup.
- Visible without the passphrase: how many entries exist, their approximate size, and whether premium is on.
- Encryption does not protect against malware or browser extensions that can read the page while it is unlocked.
- The site must be served over https. Browsers turn off encryption on plain http, except on localhost.

## Free and premium

Free: unlimited entries, moods, tags, search, calendar, encryption, backup and export.
Premium: insights (mood over time, streak, top tags, on this day) and guided pages.

To sell it, copy `.env.example` to `.env.local` and fill it in:

1. In Stripe, create a recurring price and turn on the customer portal.
2. Run `node scripts/license.mjs keygen` and paste the line it prints. Keep this key: changing it voids every licence.
3. Set `APP_URL` to the public https address.

After payment the server gives the browser a signed licence. The browser renews it about once a day while the plan is
active, and it works offline for up to 35 days. `node scripts/license.mjs issue 365` prints a free licence for a
tester; paste it in Settings. That also lets you try premium without Stripe.

Because there are no accounts, a licence key can be shared, and someone determined can bypass the check in their own
browser. That is the cost of not knowing who the users are.

## Later: sentiment analysis

Run the model in the browser (a web worker is a good place), because sending entries to a server would break the
privacy promise. Store the result as a new optional field on `Entry` in `lib/journal.ts`: it is then encrypted and
backed up with the rest. Show it in `components/Insights.tsx`, next to the mood people record themselves.
If a server model is ever used, make it opt-in and update the privacy text.

## Where things are

- `lib/crypto.ts` encryption, `lib/db.ts` storage, `lib/store.ts` the unlocked journal and saving
- `lib/license.ts` licence format, `lib/billing.ts` Stripe (server only)
- `components/` screens, `app/api/` billing routes
