# TL;DR Generator — Contentful App

Adds a **Generate TL;DR** button under a Rich Text field in the Contentful entry editor. It collects every text-bearing field on the entry (including linked block entries), calls your **AWS Lambda** via API Gateway, and writes a Rich Text "summary + key takeaways" document for editors to review.

## How it works

- **Entry field** (`src/locations/Field.tsx`): Contentful rich text editor + Generate button. Collects content, then `POST`s to API Gateway.
- **AWS Lambda** (`lambda/generate-tldr.mjs`): calls OpenAI and returns a Contentful Rich Text document.
- **Config screen**: optional OpenAI key / model / API base URL (installation parameters).

Default API base: `https://3cr4uu53af.execute-api.us-east-2.amazonaws.com`  
Request path: `POST /generate-tldr`

## Lambda setup (copy-paste)

1. Create a Lambda with runtime **Node.js 20.x**.
2. Paste the contents of [`lambda/generate-tldr.mjs`](lambda/generate-tldr.mjs) as `index.mjs`.
3. Set handler to `index.handler`.
4. Optional env vars: `OPENAI_API_KEY`, `OPENAI_MODEL`.
5. API Gateway HTTP API (or REST):
   - Route: `POST /generate-tldr` → this Lambda
   - Also allow `OPTIONS /generate-tldr` (CORS), or use the Lambda’s built-in OPTIONS response
   - Integrate with your existing stage URL so the full URL is:
     `https://3cr4uu53af.execute-api.us-east-2.amazonaws.com/generate-tldr`

Quick test:

```bash
curl -s -X POST 'https://3cr4uu53af.execute-api.us-east-2.amazonaws.com/generate-tldr' \
  -H 'Content-Type: application/json' \
  -d '{"content":"Title: Hello\n\nBody: World","openaiApiKey":"sk-..."}'
```

## Local development

```bash
npm install
npm start
npm test
npm run build
```

## Deploy the Contentful app UI

```bash
npm run build
CONTENTFUL_ORG_ID=... CONTENTFUL_APP_DEF_ID=... CONTENTFUL_ACCESS_TOKEN=... npm run upload-ci
```

No Contentful App Functions required.

## Install checklist

1. Install the app; optionally set OpenAI key (skip if set on Lambda).
2. Assign the app as the editor for your Rich Text TL;DR field.
