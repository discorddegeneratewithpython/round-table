<p align="center">
  <a href="https://roundtabledebate.com"><img src="docs/banner.png" alt="Round Table. Pull up a chair. Flow the round." width="100%"></a>
</p>

<p align="center">
  <a href="https://roundtabledebate.com"><img src="https://img.shields.io/badge/take%20a%20seat-roundtabledebate.com-6c3fb5?style=for-the-badge" alt="Open Round Table"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/formats-PF%20%C2%B7%20LD%20%C2%B7%20Policy%20%C2%B7%20Congress%20%C2%B7%20Worlds-8552d1" alt="Formats">
  <img src="https://img.shields.io/badge/sign--up-not%20needed-a47be0" alt="No sign-up">
  <img src="https://img.shields.io/badge/license-GPL--3.0-4f3570" alt="GPL-3.0">
</p>

**Round Table is a debate flowing app for the whole table.** Flow on your phone or laptop, drop speeches to the room, and work your partner's flow with them while the round is still going. It's fast when the 1AR is, and calm when you aren't.

![The landing page, the start screen, the round menu and a live flow on a phone](docs/phones.png)

**What's new:** see the [changelog](CHANGELOG.md) and [update posts](https://github.com/discorddegeneratewithpython/round-table/releases).

## The flow

Columns follow the speeches. Arguments slide out of the way as responses come in, so you write instead of rearranging.

![A Public Forum flow on a laptop](docs/flow.png)

- Public Forum, Lincoln-Douglas, Policy, Congress and World Schools layouts
- Aff and neg tabs you can rename and reorder
- Keyboard shortcuts, undo and redo, strikethrough, bold and extension arrows
- Speech and prep timers, plus a built-in tutorial
- Save your flow to a file, or export it to Excel

## The table

Hit the table button to set one up.

| | What you get | Who sees it |
|---|---|---|
| **Round code** | Speeches dropped to the room | Everyone at the table, opponents included |
| **Partner code** | Live partner flows you can both edit | Your partner. Keep it that way |

- **Speech drop.** Share a `.docx`, `.txt` or `.md` file, or paste the text. Others read it in the app or download it as text.
- **Partner flow.** Switch between yours and theirs on the main board. Edits sync card by card. If you both change one card, both versions are kept.
- **Speech builder.** Mark cards **Extend**, **Read** or **Drop**, add your blocks, and copy a ready outline.

A table holds 12 people and 16 speeches, and clears itself after 4 hours.

## Make it yours

Dark or light. Pick your aff and neg colors, turn them pastel, or gray out the cards. Table purple comes standard.

## Good to know

- Anyone with a code can use it, so share codes only with the people who should have them.
- Speech drop shares the text of a document. Word formatting, images and PDFs don't come along.
- AI helpers are in the works and switched off.

## Under the hood

SvelteKit on Cloudflare Workers, with one Durable Object per round.

## Run your own table

### Run it

Use Node.js 22.6 or newer. Clone the repo, open a terminal in it, and run:

```sh
npm ci
npm run build
npx wrangler dev
```

Rooms need Durable Objects, so use `wrangler dev`; with plain `npm run dev` the editor works but rooms don't. Open the local address it prints, then click **Start** or open `/app`. Click **Round Table** in the sidebar. Open the same local app in separate private windows or browser profiles to try the different room roles. No account, AI access code, or provider key is needed for the editor, speech exchange, partner flow, or local speech outline.

### Deploy on Cloudflare Workers

SvelteKit runs through `@sveltejs/adapter-cloudflare`. Each room is a Durable Object (`worker/rooms.ts`) that deletes its own data with an alarm when the room expires after four hours. No database setup or environment variables are needed for the preview.

1. `npx wrangler login`
2. `npm run deploy`

Anyone who has the address can create rooms; there is no login. Room codes are bearer access. Limits: about 80 open rooms, 12 people and 16 speeches per room. The Free plan has daily request and Durable Object limits, and requests fail once they are used up. Open rooms check for changes every three seconds, so close the tab when a round is over.

#### Enable AI only if you want it

Configure these server-side environment variables. Do not paste a provider key into the browser, commit it, or send it in chat. In development, an ignored `.env` file works; in production use your hosting platform's protected environment settings.

- `OPENAI_API_KEY`: a provider key for a project you control. Use a budget and check its terms and privacy settings.
- `OPENAI_MODEL`: an available OpenAI model ID that supports Chat Completions and `max_completion_tokens`.
- `FLOWER_AI_ACCESS`: a separate strong access code you give only to users allowed to spend against the key. Users enter this code, never the provider key, in **AI setup and privacy** and opt in there. It is held only in the current tab.

AI sends the input text to the provider. Get any needed permission for shared material, and check your tournament's AI rules. Use is limited to eight requests per minute per running function instance. On Cloudflare several instances can run at once, so this is not a real limit or a billing cap. Add provider-level budget controls. The provider integration is wired but not verified with a live key. The app was tested using simulated AI output and with AI disabled.

### Checks

```sh
npm run check
npm run build
npx playwright install chromium
npm run test:round
```

The tests run the built app in Cloudflare's local runtime. They cover document sharing and team isolation across separate browsers, live flow changes, prep flags feeding the local outline, disabled AI, draft pre-flow/import and per-box analytics with a simulated provider, room limits, and simultaneous writes.

## Credit where it's due

Round Table is a fork of **[Flower](https://github.com/Ashwagandhae/debate-flow)** by [Ashwagandhae](https://github.com/Ashwagandhae). The flow editor, debate templates, timers and saves that make this a great place to debate started there. Go give it a star.

Released under [GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html), same as Flower.

<p align="center"><sub>Save your partner a chair.</sub></p>
