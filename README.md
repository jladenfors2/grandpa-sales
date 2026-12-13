# Estate Seller

Photograph things from an estate, get an AI identification and Tradera price estimate,
and list them on Tradera. Next.js + SQLite, single user.

## Run locally

```bash
npm install
cp .env.example .env.local   # then set ANTHROPIC_API_KEY
npm run dev
```

Open http://localhost:3000. On your phone (same wifi), open http://<your-computer-ip>:3000
to take photos with the phone camera.

No API key yet? Set `APPRAISAL_MOCK=true` to try the flow with fake appraisals.

The app UI and the AI's appraisal texts are in Swedish. Set `ESTATE_TITLE` to change the overview header (default "Farfars saker").

## How it works

1. **Add item**: take/choose 1–6 photos (whole item + close-ups of marks), add notes. Photos are
   shrunk in the browser to 1600 px JPEG before upload.
2. **Appraisal** runs in the background (Claude with web search for comparable sales):
   identification, price range in SEK, start/buy-now price, a Swedish Tradera title and
   description, a category suggestion, warnings about photos (people, documents) and other
   items spotted in the background. Photos with several items are valued per piece, and each
   piece can be split into its own item.
3. **List**: publish on Tradera via the API, or copy the text and list by hand, then paste the
   Tradera link. Mark as sold with the final price.
4. **Overview** (`/`): every item with status, price range, totals and filters.

## Tradera

Without Tradera API keys, "Create listing" runs in **demo mode** (simulated). For real listings:

1. Register an app at https://api.tradera.com (Tradera must approve API access).
2. Set `TRADERA_APP_ID`, `TRADERA_APP_KEY`, `TRADERA_PUBLIC_KEY`. Try `TRADERA_SANDBOX=1` first.
3. In Tradera's developer portal, set the app's return URL to `https://<your-app>/tradera/callback`.
4. In the app: Settings → Connect Tradera account.

The Tradera client (`src/lib/tradera.ts`) is built from Tradera's SOAP v3 WSDL but has **not been
tested against the live API yet**: try the sandbox first.

## Deploy to Railway

1. Push this folder to a GitHub repo and create a Railway service from it (Nixpacks detects Next.js;
   build `npm run build`, start `npm start`).
2. Add a **Volume** mounted at `/data` and set `DATA_DIR=/data` (the SQLite file and photos live there;
   without a volume they're wiped on every deploy).
3. Set `ANTHROPIC_API_KEY` (and Tradera variables) in Railway's Variables.
4. Run a single instance: SQLite and background appraisals assume one server process.

There's no login. Anyone with the URL can see and edit everything, so keep the URL private or
add auth before sharing it.

## Code map

- `src/lib/appraise.ts`: Claude prompt and call (web search + strict `submit_appraisal` tool)
- `src/lib/appraisal-schema.ts`: appraisal fields (zod)
- `src/lib/tradera.ts`: Tradera SOAP client + demo mode
- `src/lib/db.ts`, `src/lib/items.ts`: SQLite schema and queries
- `src/app/page.tsx`: overview · `src/app/items/new`: capture · `src/app/items/[id]`: item page
- `src/app/actions.ts`: server actions
