# TL;DR Generator — Contentful App

Adds a **Generate TL;DR** button to a text field in the Contentful entry editor. When clicked, it collects every text-bearing field on the entry (Symbol, Text, Rich Text, and Symbol lists), sends the combined content to OpenAI via a Contentful Function, and writes a compressed "TL;DR + Key takeaways" answer block back into the field for the editor to review before publishing.

Why: competitor pages (Motivosity, Betterworks, Achievers, Reclaim) all open with a compressed, list-based answer block that search/AI engines can lift. This app makes producing that block a one-click step.

## How it works

- **Entry field location** (`src/locations/Field.tsx`): renders a textarea for the TL;DR field plus the Generate TL;DR button. On click it gathers all other text fields from the entry and invokes the `generateTldr` App Action.
- **App Action + Function** (`functions/generate-tldr.ts`): runs server-side on Contentful infrastructure, calls OpenAI's Chat Completions API, and returns the summary. The OpenAI API key never reaches the browser bundle.
- **Config screen** (`src/locations/ConfigScreen.tsx`): where a space admin sets the OpenAI API key and (optionally) model. Stored as app installation parameters and read by the function at runtime.

## Local development

```bash
npm install
npm start        # dev server on http://localhost:3000
npm test         # unit tests (vitest)
npm run build    # production bundle + function bundle into ./build
```

## Deploy & install

1. Create the app definition (interactive; needs a CMA token with org access):

   ```bash
   npm run create-app-definition
   ```

   - App location: **Entry field** (field types: Text) and **App configuration screen**.
   - Frontend: your hosted URL, or use Contentful hosting via the upload step below.

2. Build and upload the bundle (includes the function):

   ```bash
   npm run build
   npm run upload
   ```

3. Create the App Action from the manifest:

   ```bash
   CONTENTFUL_ORG_ID=... CONTENTFUL_APP_DEF_ID=... CONTENTFUL_ACCESS_TOKEN=... npm run upsert-actions
   ```

4. Install the app into your space/environment, paste your OpenAI API key on the configuration screen, and save.

5. On your content type, open the TL;DR field's **Appearance** settings and select this app as the editor.

## Future phase: auto-generate on publish

Deferred by design. The OpenAI logic in `functions/generate-tldr.ts` is exported as a standalone `generateTldr()` function so a future App Event Handler (subscribed to `Entry.publish`) can reuse it: on publish, if the TL;DR field is empty, generate it, patch the entry via CMA, and republish.
