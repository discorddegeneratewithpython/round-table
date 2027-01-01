<p align="center">
  <a href="https://roundtabledebate.com"><img src="docs/banner.png" alt="Round Table. debate flow, upgraded." width="100%"></a>
</p>

<p align="center">
  <a href="https://roundtabledebate.com"><b>Open it</b></a> &nbsp;·&nbsp;
  <a href="https://github.com/discorddegeneratewithpython/round-table/releases/latest"><b>Get the Windows / Mac app</b></a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md"><b>What's new</b></a>
</p>

# hey, this is Round Table

It's the flowing app I wanted for debate, so I'm building it. You flow the round, send speeches, work with your partner and keep your whole tournament in one place.

It's free. No account, no sign up, just pull up a chair.

![A round being flowed on a laptop](docs/flow.png)

## features

take the tour, one seat at a time.

**during the round**

- **Live typing**: in a round, watch your partner's words land as they type, one person per card at a time
- **Bold and highlight**, skips, numbered stacks and your own format
- [**Speech drop**](docs/feature-speech-drop.md): for every "wait, can you send me that?"
- [**Partner flow**](docs/feature-partner-flow.md): peek at your partner's flow (and fix it) while they're still writing. invite them with a QR code or a text
- **Team notes**: one notes page for you and your partner
- [**Speech builder**](docs/feature-speech-builder.md): your flow and your blocks, stacked into a speech you can read
- [**Notes on arguments**](docs/feature-notes.md): little reminders to yourself that never get read out loud
- [**Lock in**](docs/feature-lock-in.md): one tap and everything you don't need is gone

**after the round**

- [**Tournament workspaces**](docs/feature-tournaments.md): your whole tournament in one spot, so your RFDs stop living in your camera roll
- [**Your drive**](docs/feature-drive.md): folders, search and undo-my-mistake for every flow
- **Cloud backup**: no account, just a recovery key, and your flows come with you to another device

**wherever you are**

- [**Offline and desktop apps**](docs/feature-offline-and-desktop.md): for when the school wifi gives up, plus apps for Windows and Mac

![A tournament workspace with the RFD saved under Round 1](docs/tournament.png)

**early beta**

[Revolution](https://roundtabledebate.com/beta) turns your flow into your speech: a speech tab to read from, a ready-to-read switch with your read time, and cards you can send straight to your partner. It's early, so don't debut it in finals.

## yes, it works on your phone

![Round Table on a phone: flowing, a tournament round, and the table](docs/phones.png)

Hit Share, then Add to Home Screen, and it opens like a real app with its own icon. It keeps its own saved flows, separate from the ones in Safari, so download anything you want to bring over.

It does PF, LD, Policy, Congress and Worlds, so bring whoever. And it's purple. You can change the colors, but I don't know why you'd do that to me.

## stuff that might bite you

I'd rather you hear this from me than find out mid round.

- **Two codes, don't mix them up.** The round code is for dropping speeches, so everyone in the round can read them, opponents too. The partner code is for your partner only.
- Rounds end after 10 quiet minutes or 4 hours, and dropped speeches go with them. Your flows stay on your device.
- Anyone with a code can get in, so don't post them places.
- A PDF or Word file you drop downloads as the real thing, comments and author name included, so check what's in it. Speeches top out around 200,000 characters, files at 10 MB each and 25 MB a round. Scans don't work.
- Your flows live on your device. Clear your browser data and they're gone, unless you've turned on cloud backup (File button). Backups are locked on your device before they're sent, so the server can't read them. Lose your recovery key and every device, and nobody can get it back. A backup nobody uses for a year is deleted.
- There's some AI stuff in the code. It's turned off.

## want your own table?

Go for it. You need Node 22.6 or newer.

```sh
npm ci
npm run build
npx wrangler dev
```

Use `wrangler dev`, not `npm run dev`, or the editor works but rounds don't.

To put it on your own Cloudflare account, run `npx wrangler login` and then `npm run deploy`. There's no database to set up. There's also no login, so anyone with your address can make rounds (up to 200 at once, 12 people and 16 speeches each). The free plan has daily limits, and open rounds check for changes every few seconds, so close the tab when you're done.

It's SvelteKit on Workers with one Durable Object per round. If you want to poke at the AI, [read this first](docs/ai.md). Tests are `npm run check`, then `npx playwright install chromium` and `npm run test:round`.

## thank you, Flower

Round Table started from [Flower](https://github.com/Ashwagandhae/debate-flow) by [Ashwagandhae](https://github.com/Ashwagandhae), who already had the hard part figured out: a really good flow editor. The editor, templates, timers and saving all started there, and Round Table wouldn't exist without it. Go star it, seriously.

[GPL-3.0](https://www.gnu.org/licenses/gpl-3.0.html), same as Flower.
