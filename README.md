# Flower Round Desk

A GPL-3.0 fork of [Flower](https://github.com/Ashwagandhae/debate-flow), based on upstream commit `5bc63b8`. The original Flower flow editor, debate templates, timers, saves, and exports are still part of the app. The new Round Desk adds speech sharing and prep tools beside the flow.

## Run it

Use Node.js 22.6 or newer. Unzip the source, open a terminal in the `flower-round-desk` folder, and run:

```sh
npm ci
npm install -g netlify-cli
netlify dev --offline
```

Rooms need Netlify Blobs, so use `netlify dev`; with plain `npm run dev` the editor works but rooms don't. Open the local address it prints, then click **Start** or open `/app`. Click **Round Desk** in the sidebar. Open the same local app in separate private windows or browser profiles to try the different room roles. No account, AI access code, or provider key is needed for the editor, speech exchange, partner flow, or local speech outline.

## Use it during a round

- **Speech drop:** Create a round and share the round code with participants. Paste a speech or import `.docx`, `.txt` or `.md`. Recipients can preview and download the extracted text. This version does not send the original file or preserve Word formatting, images, or footnotes reliably. PDF and legacy `.doc` are not supported.
- **Partner flow:** Send the separate partner code only to your teammate. In Partner flow, opt in to share. Partners see your read-only flow notes, speech column, prep flags, and possible response gaps. A gap means no response is entered in the next column, not proof that a speaker missed or conceded an argument. Switching sharing off retracts the server's snapshot on the next successful refresh; it cannot retract previously viewed or copied material.
- **Prep flags:** Right-click a non-empty flow box (or click its three-dot button) and choose **Extend**, **Read**, or **Drop**. Choose the same flag again to clear it. The flags are distinct from Flower's existing extension arrows.
- **Speech builder:** Upload a block file and check the blocks you want to read. Separate blocks with a blank line or a line of three dashes. The local outline combines those blocks verbatim with your Extend and Read notes, grouped by flow tab. Dropped and unmarked notes are left out. The optional AI draft uses that outline. Verify the draft and citations before reading.
- **AI pre-flow:** With AI configured and explicitly enabled in the app, generate a draft from a shared speech. The automatic option drafts new room speeches without clicking each one; review, edit and import as a separate flow tab. It doesn't overwrite the current flow or guess where an argument belongs in an existing tab.
- **Generate analytics:** Right-click a specific box and choose **Generate analytics**. Confirm generation in Round Desk, then review and copy the suggested responses. AI never changes your flow automatically.

## Deploy on Netlify

The app is set up for Netlify: SvelteKit runs through `@sveltejs/adapter-netlify`, rooms are stored in Netlify Blobs, and `netlify/functions/expire-rounds.mts` deletes expired rooms hourly. `netlify.toml` holds the build settings. No environment variables or database setup are needed for the preview.

1. A parent or guardian creates the Netlify account and accepts its terms.
2. In Netlify, choose **Add new project**, **Import an existing project**, then GitHub. Give Netlify access to this repository only.
3. Keep the settings from `netlify.toml` and deploy. Leave the AI variables below unset.
4. Open the `netlify.app` address on two devices, create a round on one and join it on the other.

Things to know:

- Anyone who has the address can open the app and create rooms. There is no login.
- Room codes are bearer access: anyone with the round code can read dropped speeches; anyone who also has the partner code can see shared flows. Don't share either more widely than intended.
- Rooms stop working after four hours. Their data is removed by the next hourly cleanup, which runs on the published production deploy only. Up to about 80 rooms, 12 people and 16 speeches per room.
- The Free plan has a monthly credit limit (300 at the time of writing). Each production deploy, request, compute second and byte counts against it, and the site pauses when it runs out. Open rooms check for changes every three seconds, so close the tab when a round is over.
- This is not a static site: Netlify's drag-and-drop upload of the `build` folder will not work. Deploy from the repository or with the Netlify CLI.

### Enable AI only if you want it

Configure these server-side environment variables. Do not paste a provider key into the browser, commit it, or send it in chat. In development, an ignored `.env` file works; in production use your hosting platform's protected environment settings.

- `OPENAI_API_KEY`: a provider key for a project you control. Use a budget and check its terms and privacy settings.
- `OPENAI_MODEL`: an available OpenAI model ID that supports Chat Completions and `max_completion_tokens`.
- `FLOWER_AI_ACCESS`: a separate strong access code you give only to users allowed to spend against the key. Users enter this code, never the provider key, in **AI setup and privacy** and opt in there. It is held only in the current tab.

AI sends the input text to the provider. Get any needed permission for shared material, and check your tournament's AI rules. Use is limited to eight requests per minute per running function instance. On Netlify several instances can run at once, so this is not a real limit or a billing cap. Add provider-level budget controls. The provider integration is wired but not verified with a live key. The app was tested using simulated AI output and with AI disabled.

## Checks

```sh
npm run check
npm run build
npm install -g netlify-cli
npx playwright install chromium
npm run test:round
```

The tests run the built app on the Netlify CLI with its local Functions and Blobs. They cover document sharing and team isolation across separate browsers, live flow changes, prep flags feeding the local outline, disabled AI, draft pre-flow/import and per-box analytics with a simulated provider, and room limits. A separate script checks that simultaneous writes to a room are all kept. Netlify's local emulator does not make conditional writes atomic, so that script serializes them; the behavior on hosted Netlify has not been exercised yet.
