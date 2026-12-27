# Flower Round Table

A GPL-3.0 fork of [Flower](https://github.com/Ashwagandhae/debate-flow), based on upstream commit `5bc63b8`. The original Flower flow editor, debate templates, timers, saves, and exports are still part of the app. The new Round Table adds speech sharing and prep tools beside the flow.

## Run it

Use Node.js 22.6 or newer. Unzip the source, open a terminal in the `flower-round-desk` folder, and run:

```sh
npm ci
npm run build
npx wrangler dev
```

Rooms need Durable Objects, so use `wrangler dev`; with plain `npm run dev` the editor works but rooms don't. Open the local address it prints, then click **Start** or open `/app`. Click **Round Table** in the sidebar. Open the same local app in separate private windows or browser profiles to try the different room roles. No account, AI access code, or provider key is needed for the editor, speech exchange, partner flow, or local speech outline.

## Use it during a round

- **Speech drop:** Create a round and share the round code with participants. Paste a speech or import `.docx`, `.txt` or `.md`. Recipients can preview and download the extracted text. This version does not send the original file or preserve Word formatting, images, or footnotes reliably. PDF and legacy `.doc` are not supported.
- **Partner flow:** Send the separate partner code only to your teammate. In Partner flow, opt in to share. Partners see your read-only flow notes, speech column, prep flags, and possible response gaps. A gap means no response is entered in the next column, not proof that a speaker missed or conceded an argument. Switching sharing off retracts the server's snapshot on the next successful refresh; it cannot retract previously viewed or copied material.
- **Prep flags:** Right-click a non-empty flow box (or click its three-dot button) and choose **Extend**, **Read**, or **Drop**. Choose the same flag again to clear it. The flags are distinct from Flower's existing extension arrows.
- **Speech builder:** Upload a block file and check the blocks you want to read. Separate blocks with a blank line or a line of three dashes. The local outline combines those blocks verbatim with your Extend and Read notes, grouped by flow tab. Dropped and unmarked notes are left out. The optional AI draft uses that outline. Verify the draft and citations before reading.
- **AI pre-flow:** With AI configured and explicitly enabled in the app, generate a draft from a shared speech. The automatic option drafts new room speeches without clicking each one; review, edit and import as a separate flow tab. It doesn't overwrite the current flow or guess where an argument belongs in an existing tab.
- **Generate analytics:** Right-click a specific box and choose **Generate analytics**. Confirm generation in Round Table, then review and copy the suggested responses. AI never changes your flow automatically.

## Deploy on Cloudflare Workers

SvelteKit runs through `@sveltejs/adapter-cloudflare`. Each room is a Durable Object (`worker/rooms.ts`) that deletes its own data with an alarm when the room expires after four hours. No database setup or environment variables are needed for the preview.

1. A parent or guardian creates the Cloudflare account and accepts its terms.
2. `npx wrangler login --device`, approved by the account holder.
3. `npm run deploy`

Anyone who has the address can create rooms; there is no login. Room codes are bearer access. Limits: about 80 open rooms, 12 people and 16 speeches per room. The Free plan has daily request and Durable Object limits, and requests fail once they are used up. Open rooms check for changes every three seconds, so close the tab when a round is over.

### Enable AI only if you want it

Configure these server-side environment variables. Do not paste a provider key into the browser, commit it, or send it in chat. In development, an ignored `.env` file works; in production use your hosting platform's protected environment settings.

- `OPENAI_API_KEY`: a provider key for a project you control. Use a budget and check its terms and privacy settings.
- `OPENAI_MODEL`: an available OpenAI model ID that supports Chat Completions and `max_completion_tokens`.
- `FLOWER_AI_ACCESS`: a separate strong access code you give only to users allowed to spend against the key. Users enter this code, never the provider key, in **AI setup and privacy** and opt in there. It is held only in the current tab.

AI sends the input text to the provider. Get any needed permission for shared material, and check your tournament's AI rules. Use is limited to eight requests per minute per running function instance. On Cloudflare several instances can run at once, so this is not a real limit or a billing cap. Add provider-level budget controls. The provider integration is wired but not verified with a live key. The app was tested using simulated AI output and with AI disabled.

## Checks

```sh
npm run check
npm run build
npx playwright install chromium
npm run test:round
```

The tests run the built app in Cloudflare's local runtime. They cover document sharing and team isolation across separate browsers, live flow changes, prep flags feeding the local outline, disabled AI, draft pre-flow/import and per-box analytics with a simulated provider, room limits, and simultaneous writes.
