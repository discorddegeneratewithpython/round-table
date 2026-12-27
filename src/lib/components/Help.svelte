<script lang="ts">
	import { openPopup } from '$lib/models/popup';
	import { isChangelogVersionCurrent } from '$lib/models/version';
	import Shortcuts from './Shortcuts.svelte';
	import Button from './Button.svelte';
	import Changelog from './Changelog.svelte';

	export let closePopup: () => void;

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
				'**Flowing:** columns for each speech, responses that line up, undo, and multiple flows.',
				'**Speech drop:** share your speech file with everyone in the round.',
				'**Partner flow:** see your partner’s flow and edit it together.',
				'**Speech builder:** turn your answers and your block file into one speech.',
				'Plus speech and prep timers, dark mode, presentation mode and backups.'
			]
		],
		[
			'How do I start flowing?',
			[
				'Tap **aff** or **neg** on the left to make a flow. **first / second** swaps who speaks first.',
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
				'Press the **Round Table** button. Type your name and **Create round**, then send people the round code. They type it in and **Join round**.',
				'Rooms close after 4 hours and hold up to 12 people. No signal means no room, but the rest of the app keeps working.'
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
				'On your flow, right-click a box (or tap its **⋯**) and mark your answers **Read in speech** or **Extend in speech**.',
				'Open **Round Table**, then **Speech builder**, and upload your block file. A Verbatim-style .docx works best: it finds your cards and keeps only the highlighted words.',
				'Tick the cards you want. They land under the answer they fit best, or choose the answer yourself before ticking.',
				'Drag ⠿ or use the arrows to reorder, type in any box to edit, then **Copy** or **Download**. Your file, ticked cards and edits stay on this device through a reload, until you tap **Clear builder**.',
				'No AI writes anything. It only arranges your own words.'
			]
		],
		[
			'How do the timers work?',
			[
				'Open the clock at the bottom left for the speech timer and both prep timers. A running timer stays visible after you close it.',
				'Turn on **Annoying beep** if you want noise when time is up. **Pop out timer** floats it over other apps (Chrome and Edge).'
			]
		],
		[
			'Where are my flows saved? Can I lose them?',
			[
				'They save by themselves in this browser, on this device. Clearing your browser data erases them.',
				'Open **File** to download your flows, open a saved file, or keep a backup folder (Chrome and Edge).'
			]
		],
		[
			'What is presentation mode?',
			['Just the flow, full screen and bigger. Press **Present**, or Alt+P on a computer.']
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
	const parts = (line: string) => line.split('**');
</script>

<div class="top customScrollbar">
	<div class="questions">
		{#each questions as [question, answer]}
			<details>
				<summary>{question}</summary>
				{#each answer as line}
					<p>
						{#each parts(line) as part, i}{#if i % 2}<strong>{part}</strong
								>{:else}{part}{/if}{/each}
					</p>
				{/each}
			</details>
		{/each}
	</div>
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
		padding: calc(var(--button-size, 40px) + var(--padding)) var(--padding) var(--padding);
	}
	details {
		border-bottom: 1px solid var(--background-active);
	}
	summary {
		cursor: pointer;
		padding: 12px 4px;
		font-weight: 600;
		line-height: 1.35;
	}
	summary:hover {
		background: var(--background-indent);
	}
	p {
		margin: 0 4px 10px;
		line-height: 1.5;
		font-size: 0.92rem;
	}
	section {
		margin-top: var(--padding);
		border-radius: var(--border-radius);
		padding: var(--padding-small);
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: var(--padding-small);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
