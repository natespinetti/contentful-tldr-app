# TL;DR Generator — Contentful App

Adds a **Generate TL;DR** button to a text field in the Contentful entry editor. When clicked, it collects every text-bearing field on the entry (Symbol, Text, Rich Text, and Symbol lists), sends the combined content to OpenAI via a Contentful Function, and writes a compressed "TL;DR + Key takeaways" answer block back into the field for the editor to review before publishing.

Why: competitor pages (Motivosity, Betterworks, Achievers, Reclaim) all open with a compressed, list-based answer block that search/AI engines can lift. This app makes producing that block a one-click step.

## How it works

- **Entry field location** (`src/locations/Field.tsx`): renders a textarea for the TL;DR field plus the Generate TL;DR button. On click it gathers all other text fields from the entry, resolves linked block entries (e.g. a landing page's Blocks field, up to 2 levels deep), and calls OpenAI's Chat Completions API with the combined content.
- **Config screen** (`src/locations/ConfigScreen.tsx`): where a space admin sets the OpenAI API key and (optionally) model. Stored as app installation parameters.
- The OpenAI call currently happens client-side because the Contentful organization is not entitled to App Functions. A server-side App Action function is kept ready in `functions/generate-tldr.ts` (see the note in that file for how to re-enable it after an org upgrade), which would keep the API key out of the browser.

## Local development

```bash
npm install
npm start        # dev server on http://localhost:3000
npm test         # unit tests (vitest)
npm run build    # production bundle + function bundle into ./build
```

## Deploy & install

The app is deployed as app definition `3mnYs5x7TWl0ClS5o6eUXJ` ("TLDR App") in org `7wegjkedNtsZG0CsU15qbj`, hosted on Contentful (bundle upload). To ship a new version:

```bash
npm run build
CONTENTFUL_ORG_ID=7wegjkedNtsZG0CsU15qbj \
CONTENTFUL_APP_DEF_ID=3mnYs5x7TWl0ClS5o6eUXJ \
CONTENTFUL_ACCESS_TOKEN=$(python3 -c "import json;print(json.load(open('$HOME/.contentfulrc.json'))['managementToken'])") \
npm run upload-ci
```

To develop locally instead, run `npm start` and point the app definition's frontend at the dev server URL; switch back by re-running the upload (which re-activates Contentful hosting).

Install checklist for a new space/environment:

1. Install the app, paste your OpenAI API key on the configuration screen, and save.
2. On your content type, open the TL;DR field's **Appearance** settings and select this app as the editor.

## Future phase: auto-generate on publish

Deferred by design. The OpenAI logic in `functions/generate-tldr.ts` is exported as a standalone `generateTldr()` function so a future App Event Handler (subscribed to `Entry.publish`) can reuse it: on publish, if the TL;DR field is empty, generate it, patch the entry via CMA, and republish.
