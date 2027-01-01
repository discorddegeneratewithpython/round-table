<script lang="ts">
	import { base } from '$app/paths';
	import { revolution } from '$lib/beta/track';
	import { openPopup } from '$lib/models/popup';
	import { isChangelogVersionCurrent } from '$lib/models/version';
	import Shortcuts from './Shortcuts.svelte';
	import Button from './Button.svelte';
	import Changelog from './Changelog.svelte';

	export let closePopup: () => void;

	// /beta and /revolution have more than the main site does
	const early = base !== '';

	// Plain words, short answers. **Double stars** mark the names of things on screen.
	const questions: [string, string[]][] = [
		[
			'What is Round Table?',
			[
				'A flowing app for debate that runs in your browser. You flow the round, share speeches, work with your partner and put your next speech together in one place.',
				'No account needed. It is built on Flower, a free open source flowing app.'
			]
		],
		[
			'What are its features?',
			[
				'**Flowing:** columns for each speech, responses that line up, bold and highlight, skips and numbered stacks, undo, and your own format.',
				'**Speech drop:** share your speech file with everyone in the round.',
				'**Partner flow:** see your partner type as it happens and edit together, with a page of team notes.',
				'**Speech builder:** turn your answers and your block file into one speech.',
				'**Your drive:** folders, tournaments, search, trash and older versions.',
				'Plus speech and prep timers, dark mode, presentation mode, cloud backup and apps for Windows and Mac.',
				'**Early beta** (roundtabledebate.com/beta): a speech tab to read from, and cards you can send your partner.',
			]
		],
		[
			'How do I start flowing?',
			[
				'Tap **+ New flow** on the home screen, then pick a side. Inside a flow, **aff** and **neg** on the left add more.',
				'Type in a box. Enter adds a box below, Shift+Enter adds a response in the next column.',
				'Want a different format? Pick your debate style in **Settings** (the gear).'
			]
		],
		[
			'How do I select, move or delete several boxes?',
			[
				'Shift-click the boxes, then use the bar that appears to move, bold, cross out or delete them. One undo brings them back.',
				'Drag the edge of a column header to make it wider. Double-click the edge to reset.'
			]
		],
		[
			'How do I join or start a round?',
			[
				'Press the **Round Table** button. Type your name and **Start a new table**, then send people the round code. They enter it with their name and **Join the table**.',
				'**End round** takes you out; the last one out closes it. A room also closes after 10 quiet minutes (nobody typing, dropping a speech or joining) or 4 hours, and its dropped speeches go with it. Rooms hold up to 12 people. No signal means no room, but the rest of the app keeps working.'
			]
		],
		[
			'How do I use Speech drop?',
			[
				'In a round, open **Speech drop**, drop a PDF or Word file (or paste text) and share it. Everyone in the room can read it, **opponents included**.',
				'Files can be up to 10 MB, and a room holds 16 speeches.'
			]
		],
		[
			'How do I use Partner flow (shared flows)?',
			[
				'Whoever makes the round also gets a **partner code**. Give it only to your partner, who types it in when joining.',
				'Open **Partner flow** to see each other’s flows. You can edit theirs, and they can edit yours. Opponents can’t see any of it.'
			]
		],
		[
			'How do I use the Speech builder?',
			[
				'On your flow, **press and hold** an answer to mark it **Read in speech**, and hold again to take it off. Right-click it (or tap its **⋯**) for **Extend** and **Drop**.',
				'Open **Round Table**, then **Speech builder**, and upload your block file. A Verbatim-style .docx works best: it finds your cards and keeps only the highlighted words. PDFs do not work here.',
				'Tick the cards you want. They land under the answer they fit best, or choose the answer yourself before ticking.',
				'Drag ⠿ or use the arrows to reorder, type in any box to edit, then **Copy** or **Download**. Your file, ticked cards and edits stay on this device through a reload, until you tap **Clear builder**.',
				'No AI writes anything. It only arranges your own words.'
			]
		],
		[
			'How do the timers work?',
			[
				'Tap **timer** (the clock: at the top on a phone, bottom left on a computer) for the speech timer and both prep timers. A running timer stays visible after you close it.',
				'Turn on **Annoying beep** if you want noise when time is up. **Pop out timer** floats it over other apps (Chrome and Edge).'
			]
		],
		[
			'Where are my flows saved? Can I lose them?',
			[
				'They save by themselves in this browser, on this device. Clearing your browser data erases them.',
				'Open **File** to download your flows, open a saved file, or keep a backup folder (Chrome and Edge).',
				...(early
					? ['**Cloud backup**, also under **File**, keeps a locked copy with no account. Keep your recovery key: it brings your flows to another device.']
					: [])
			]
		],
		[
			'What is presentation mode?',
			['Just the flow, full screen and bigger. On a computer, open **⋯** on the flow toolbar, or press Alt+P.']
		],
		[
			'Can I put it on my phone’s home screen?',
			[
				'Yes. iPhone: in Safari, Share, then **Add to Home Screen**. Android: the browser menu, then **Add to home screen** or **Install**.'
			]
		],
		[
			'Does it work without internet?',
			[
				'Yes, after you have opened it once with signal: flowing, timers, saved flows, the speech builder and reading your files.',
				'Rounds need a connection. Partner changes catch up when you are back, and a speech you share with no signal is sent once you reconnect, if you keep the tab open.'
			]
		],
		[
			'Why do I see empty chairs?',
			[
				'The table is being worked on. Give it a few minutes and reload. Flows saved on your device stay put.'
			]
		],
		['Is there AI?', ['Not right now. It is switched off.']]
	];
	const app: [string, string[]] = [
		'Is there a desktop app?',
		[
			'Yes, for Windows and Mac. Get it at roundtabledebate.com/download. It opens the main site in its own window.',
			'The apps are not paid-signed, so the first launch warns you. Windows: **More info**, then **Run anyway**. Mac: **Privacy & Security**, then **Open Anyway**.'
		]
	];
	const extras: [string, string[]][] = [
		...(revolution
			? ([
					[
						'What is new in the early beta?',
						[
							'The **Speech** tab lays out your speech in flow order, with cards under each answer. **R2R** shows only the words you say.',
							'You can tick cards, place them in your partner’s speech and send them. They tap the notice, then **Add**.'
						]
					]
			  ] as [string, string[]][])
			: []),
		...(early
			? ([
					[
						'Can my partner and I type at the same time?',
						[
							'Yes. In a round with the partner code you see each other type. One person holds a card at a time.'
						]
					],
					['What are team notes?', ['One notes page for you and your partner, in **Partner flow**. Opponents never see it.']]
			  ] as [string, string[]][])
			: [])
	];
	// with the other questions about rounds, and the app ones at the end
	questions.splice(7, 0, ...extras);
	questions.splice(questions.length - 2, 0, app);
	const parts = (line: string) => line.split('**');

	// where each group starts in the list above
	const groups = [
		{ name: 'The basics', from: 0, to: 4 },
		{ name: 'Rounds with other people', from: 4, to: 7 + extras.length },
		{ name: 'Speeches and timers', from: 7 + extras.length, to: 9 + extras.length },
		{ name: 'Your flows and the app', from: 9 + extras.length, to: questions.length }
	];
	let search = '';
	$: wanted = search.trim().toLowerCase();
	$: shown = groups
		.map((g) => ({
			name: g.name,
			items: questions
				.slice(g.from, g.to)
				.filter(([q, a]) => !wanted || [q, ...a].join(' ').toLowerCase().includes(wanted))
		}))
		.filter((g) => g.items.length);
</script>

<div class="top customScrollbar">
	<input type="search" bind:value={search} placeholder="Search help" aria-label="Search help" />
	{#each shown as group (group.name)}
		<h2>{group.name}</h2>
		<div class="group">
			{#each group.items as [question, answer] (question)}
				<details>
					<summary>{question}</summary>
					<div class="answer">
						{#each answer as line}
							<p>
								{#each parts(line) as part, i}{#if i % 2}<strong>{part}</strong
										>{:else}{part}{/if}{/each}
							</p>
						{/each}
					</div>
				</details>
			{/each}
		</div>
	{:else}
		<p class="none">Nothing about that yet.</p>
	{/each}
	<section class="palette-plain">
		<ul>
			<Button
				icon="keyboard"
				text="shortcuts"
				on:click={() => {
					closePopup();
					openPopup(Shortcuts, 'Shortcuts');
				}}
			/>
			<Button
				icon="delta"
				text="what's new"
				on:click={() => {
					closePopup();
					openPopup(Changelog, 'Changelog');
				}}
				tooltip={$isChangelogVersionCurrent ? undefined : 'see new updates'}
				notification={!$isChangelogVersionCurrent}
			/>
			<Button icon="home" text="home page" link="/" on:click={closePopup} />
			<Button
				icon="angleBrackets"
				text="code"
				link="https://github.com/discorddegeneratewithpython/round-table"
				target="_blank"
			/>
			<Button
				icon="link"
				text="original Flower"
				link="https://github.com/Ashwagandhae/debate-flow"
				target="_blank"
			/>
		</ul>
	</section>
</div>

<style>
	.top {
		width: min(calc(100vw - var(--padding) * 2), 520px);
		max-height: min(calc(100dvh - var(--padding) * 4), 680px);
		box-sizing: border-box;
		overflow: auto;
		padding: calc(var(--button-size, 40px) + var(--padding) + 8px) var(--padding) var(--padding);
	}
	input {
		display: block;
		width: 100%;
		box-sizing: border-box;
		font: inherit;
		font-size: 1rem;
		color: var(--text);
		background: var(--background-indent);
		border: 1px solid transparent;
		border-radius: 10px;
		padding: 10px 14px;
	}
	input:focus {
		border-color: var(--table-text);
		outline: none;
	}
	h2 {
		margin: 18px 4px 6px;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--table-text);
	}
	.group {
		background: var(--background-indent);
		border-radius: 12px;
		overflow: hidden;
	}
	details + details {
		border-top: 1px solid var(--background-active);
	}
	summary {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		list-style: none;
		cursor: pointer;
		padding: 12px 14px;
		font-size: 0.95rem;
		font-weight: 500;
		line-height: 1.35;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary::after {
		content: '';
		flex: none;
		width: 7px;
		height: 7px;
		border-right: 2px solid var(--text-weak);
		border-bottom: 2px solid var(--text-weak);
		rotate: -45deg;
		transition: rotate 0.12s;
	}
	details[open] summary::after {
		rotate: 45deg;
	}
	summary:hover,
	details[open] summary {
		color: var(--table-text);
	}
	.answer {
		padding: 0 14px 6px;
	}
	p {
		margin: 0 0 8px;
		line-height: 1.55;
		font-size: 0.9rem;
		color: var(--text-weak);
	}
	p strong {
		color: var(--text);
	}
	.none {
		margin: 18px 4px;
	}
	section {
		margin-top: 16px;
		border-radius: var(--border-radius);
	}
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
		gap: var(--padding-small);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
