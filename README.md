<p align="center">
  <a href="https://roundtabledebate.com"><img src="docs/banner.png" alt="Round Table. debate flow, upgraded." width="100%"></a>
</p>

# hey, this is Round Table

It's a flowing app for debate. You can use it right now at **[roundtabledebate.com](https://roundtabledebate.com)**, no account or anything.

I started from [Flower](https://github.com/Ashwagandhae/debate-flow), which already had the hard part (a really good flow editor), and then kept adding the stuff that happens around the flow. Mostly the "wait, can you send me that" and "what did you have on their second contention" parts of a round.

![Round Table on a phone](docs/phones.png)

## features

take the tour, one seat at a time.

- [**Tournament workspaces**](docs/feature-tournaments.md): Every round, RFD and case from one tournament in one place
- [**Speech drop**](docs/feature-speech-drop.md): Share your speech doc with the whole round
- [**Partner flow**](docs/feature-partner-flow.md): See and edit your partner's flow live
- [**Speech builder**](docs/feature-speech-builder.md): Your flow and your blocks, put together in reading order
- [**Notes on arguments**](docs/feature-notes.md): Private reminders pinned to any argument
- [**Lock in**](docs/feature-lock-in.md): Hide everything the round does not need
- [**Your drive**](docs/feature-drive.md): Folders, search and version history for every flow
- [**Offline and desktop apps**](docs/feature-offline-and-desktop.md): Bad tournament wifi is fine, and there are Windows and Mac apps

## what I added

Make a round and you get two codes. The **round code** is for dropping speeches, so anyone in the round can read them, opponents too. The **partner code** is for your partner only: you can see each other's flows and edit them live. Please don't mix those up. If you both edit the same card at once it keeps both, so nobody's argument just vanishes mid 1AR.

You can also mark your answers Read or Extend and the Speech builder puts them together with your cards, in reading order. Give it a Verbatim style .docx and it keeps only the highlighted words (a partly highlighted word is read whole). Your speech stays on your device through a reload.

After one visit the whole thing works with no signal. Rounds are the exception, those need a connection.

And it's purple. You can change the colors but I don't know why you would.

![A Public Forum flow on a laptop](docs/flow.png)

It does PF, LD, Policy, Congress and Worlds.

On a phone, hit Share and then Add to Home Screen. It opens like a real app, with its own icon. The app keeps its own saved flows, separate from the ones in Safari, so download anything you want to bring over.

## stuff that might bite you

- Rounds disappear after 4 hours. Save your flow if you want to keep it.
- Anyone with a code can get in, so don't post them places.
- Speech drop takes PDFs, Word files or plain text. Drop a PDF or Word file and people can download the real thing, comments and author name included, so check what's in it. Speeches top out around 200,000 characters, files at 10 MB each and 25 MB a round. Scans don't work.
- There's some AI stuff in the code. It's turned off.

I write down what changes in the [changelog](CHANGELOG.md).

## running it yourself

You need Node 22.6 or newer.

```sh
npm ci
npm run build
npx wrangler dev
```

Use `wrangler dev`, not `npm run dev`, or the editor works but rounds don't.

To put it on your own Cloudflare account, run `npx wrangler login` and then `npm run deploy`. There's no database to set up. There's also no login, so anyone with your address can make rounds (up to 200 at once, 12 people and 16 speeches each). The free plan has daily limits, and open rounds check for changes every few seconds, so close the tab when you're done.

It's SvelteKit on Workers with one Durable Object per round. If you want to poke at the AI, [read this first](docs/ai.md). Tests are `npm run check`, then `npx playwright install chromium` and `npm run test:round`.

## credit

Huge credit to [Ashwagandhae](https://github.com/Ashwagandhae), who made Flower. The editor, templates, timers and saving all started there. Go star it.

[GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html), same as Flower.
