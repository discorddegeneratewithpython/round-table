import { runs } from './marks';
import type { Workbook, Buffer } from 'exceljs';
import { type BoxId, type FlowId, type Nodes, newFlowId, newBoxId, getNode } from './node';
import type { OldBox, OldFlows } from './oldType';
import { newNodes, sideDocText } from './store';
import { applyActionBundle } from './nodeAction';
import { settings, SETTINGS_VERSION, type SaveableSettings } from './settings';
import { get } from 'svelte/store';

const CURRENT_SAVE_VERSION: Version = 1 as const;

type Version = number;

type SaveableNodes = {
	nodes: Nodes;
	version: Version;
	sideDocText?: string;
};
export function getJson(nodes: Nodes, sideDocText: string): string {
	const saveable: SaveableNodes = {
		nodes,
		sideDocText,
		version: CURRENT_SAVE_VERSION
	};
	return JSON.stringify(saveable);
}

export function loadNodes(data: { [key: string]: any }): {
	nodes: Nodes;
	sideDocText: string;
} {
	// Anything else would replace the open flows with nothing.
	const old = Array.isArray(data) && data.length > 0;
	if (!old && !(data && typeof data.nodes === 'object' && data.version))
		throw new Error('Not a flow file');
	let version: Version = data?.version ?? 0;
	let upgraded = data;
	while (version < CURRENT_SAVE_VERSION) {
		if (upgrade[version]) {
			upgraded = upgrade[version](upgraded);
			version += 1;
		} else {
			throw new Error('Cannot upgrade save data');
		}
	}
	const ret: SaveableNodes = upgraded as SaveableNodes;
	if (!isTree(ret.nodes)) throw new Error('Damaged flow file');
	return { nodes: ret.nodes, sideDocText: ret.sideDocText ?? '' };
}

// Every flow and box the file points to has to be there, with its text.
function isTree(nodes: any): boolean {
	const seen = new Set<string>();
	const visit = (id: string): boolean => {
		const node = nodes?.[id];
		if (!node || seen.has(id) || !node.value || !Array.isArray(node.children)) return false;
		seen.add(id);
		if (id !== 'root' && typeof node.value.content !== 'string') return false;
		if (node.value.tag === 'flow' && !Array.isArray(node.value.columns)) return false;
		return node.children.every(visit);
	};
	return visit('root');
}

export function downloadJson(nodes: Nodes, sideDocText: string) {
	const data: string = getJson(nodes, sideDocText);
	downloadString(data, 'flow.json');
}

export function downloadSettingsJson() {
	let data = settings.convertSettingsToJson(true);
	downloadString(data, 'settings.json');
}

export function importSettingsJson(data: { [key: string]: any }) {
	if (!data['isSettings']) {
		return;
	}

	if (data['version'] != SETTINGS_VERSION) {
		return; // Handle upgrading settings here if needed in the future
	}

	try {
		settings.parseJsonToSettings(data);
	} catch (e) {
		return;
	}
}

export function downloadString(data: string, filename: string) {
	const element: HTMLAnchorElement = document.createElement('a');
	element.setAttribute('href', 'data:text/plain;charset=utf-8, ' + encodeURIComponent(data));
	element.setAttribute('download', filename);
	document.body.appendChild(element);
	element.click();
	document.body.removeChild(element);
}

function childToData(
	nodes: Nodes,
	data: string[][],
	flowId: FlowId,
	boxId: BoxId | FlowId,
	x: number,
	y: number
) {
	let height = 0;
	for (const child of getNode(nodes, boxId).unwrap().children) {
		height += childToData(nodes, data, flowId, child, x + 1, y + height);
	}
	// acutally add it to data
	while (!data[y]) {
		// make list of empty strings of length flow.columns.length
		const row: string[] = Array.from(
			{ length: getNode(nodes, flowId).unwrap().value.columns.length },
			() => ''
		);
		data.push(row);
	}
	// exclude root
	if (x >= 0) {
		const node = getNode(nodes, boxId).unwrap();
		if (node.value.tag === 'box' && node.value.isExtension) {
			data[y][x] = '→ Extended →';
		} else {
			data[y][x] = node.value.content;
		}
	}
	// return 1 height if no children
	return Math.max(1, height);
}

// TODO add extend arrows when content : empty : content cell
// Excel refuses a tab name that is empty, too long, taken (ignoring case) or has these in it,
// and the whole download silently failed when it did.
export function xlsxSheetName(wanted: string, taken: Set<string>): string {
	const clean =
		wanted
			.replace(/[*?:\\/[\]]/g, '')
			.trim()
			.replace(/^'+|'+$/g, '') || 'Flow';
	let name = clean.substring(0, 31);
	// "History" is reserved by Excel
	for (let n = 2; taken.has(name.toLowerCase()) || name.toLowerCase() === 'history'; n++) {
		const tail = ` (${n})`;
		name = clean.substring(0, 31 - tail.length) + tail;
	}
	taken.add(name.toLowerCase());
	return name;
}

function addSideDocToXlsxWorbook(wb: Workbook, sideDocText: string) {
	if (sideDocText.trim().length == 0) {
		return;
	}
	const ws = wb.addWorksheet('Notes');
	const lines = sideDocText.split(/\r?\n/);

	ws.addRows(lines.map((line) => [line]));

	const colA = ws.getColumn(1);
	colA.width = 120;
	colA.alignment = { wrapText: true, vertical: 'top' };
}

export async function downloadXlsx(nodes: Nodes, sideDocText: string) {
	// The spreadsheet library is most of the app's weight, so it only loads when asked for.
	const excel = await import('exceljs').catch(() => null);
	if (!excel)
		return window.alert("Couldn't load the spreadsheet export. Reload the page and try again.");
	const wb: Workbook = new (excel.Workbook ?? (excel as any).default.Workbook)();

	let unnamedIterator = 1;
	// the notes tab is added last and needs its name kept free
	const taken = new Set<string>(sideDocText.trim() ? ['notes'] : []);
	for (const flowId of nodes.root.children) {
		const data: string[][] = [];

		childToData(nodes, data, flowId, flowId, -1, 0);
		const rich = new Map<string, unknown>();
		for (const node of Object.values(nodes)) {
			const value = node?.value;
			if (value?.tag === 'box' && value.marks) rich.set(value.content, value.marks);
		}

		let name: string = getNode(nodes, flowId).unwrap().value.content;

		if (!name) {
			// Allows unnamed books to be downloaded
			name = 'Unnamed Flow ' + unnamedIterator;
			unnamedIterator += 1;
		}

		name = xlsxSheetName(name, taken);
		const ws = wb.addWorksheet(name);
		ws.columns = getNode(nodes, flowId)
			.unwrap()
			.value.columns.map(function (column: string) {
				return { header: column, width: 25 };
			});
		for (let y = 0; y < data.length; y++) {
			// make space for header with + 2
			const row = ws.getRow(y + 2);
			for (let x = 0; x < data[y].length; x++) {
				// light red
				let fill = 'FFFFCCCC';
				// darker red
				let border = 'FFFF9999';

				if (
					(x % 2 == 0 && !getNode(nodes, flowId).unwrap().value.invert) ||
					(x % 2 == 1 && getNode(nodes, flowId).unwrap().value.invert)
				) {
					// light blue
					fill = 'FFCCE5FF';
					// darker blue
					border = 'FF99CCFF';
				}
				const cell = row.getCell(x + 1);
				const marked = rich.get(data[y][x]);
				cell.value = marked
					? {
							richText: runs(data[y][x], marked).map((run) => ({
								text: run.text,
								// spreadsheets can't shade part of a cell, so highlights are underlined
								font: { bold: run.b, underline: run.h }
							}))
					  }
					: data[y][x];

				cell.fill = {
					type: 'pattern',
					pattern: 'solid',
					fgColor: { argb: fill }
				};
				cell.border = {
					top: { style: 'thin', color: { argb: border } },
					left: { style: 'thin', color: { argb: border } },
					bottom: { style: 'thin', color: { argb: border } },
					right: { style: 'thin', color: { argb: border } }
				};
				cell.alignment = { wrapText: true };
			}
		}
		// bold headers
		ws.getRow(1).font = { bold: true };
	}

	addSideDocToXlsxWorbook(wb, sideDocText);

	wb.xlsx
		.writeBuffer()
		.then(function (value: Buffer) {
			// build anchor tag and attach file (works in chrome)
			const a: HTMLAnchorElement = document.createElement('a');
			const data: Blob = new Blob([value], {
				type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
			});

			const url: string = URL.createObjectURL(data);
			a.href = url;
			a.download = 'flow.xlsx';
			document.body.appendChild(a);
			a.click();
			setTimeout(function () {
				document.body.removeChild(a);
				window.URL.revokeObjectURL(url);
			}, 0);
		})
		.catch(function (error) {
			console.log(error.message);
		});
}

const upgrade: {
	[key: number]: (saved: { [key: string]: any }) => SaveableNodes;
} = {
	0: upgrade_0_1
};

function upgrade_0_1(saved: { [key: string]: any }): SaveableNodes {
	const flows = saved as OldFlows;
	const nodes: Nodes = newNodes();
	for (let i = 0; i < flows.length; i++) {
		const flow = flows[i];
		const flowId = newFlowId();
		applyActionBundle(
			nodes,
			[
				{
					tag: 'add',
					parent: 'root',
					id: flowId,
					index: i,
					value: {
						tag: 'flow',
						content: flow.content,
						invert: flow.invert,
						columns: flow.columns
					}
				}
			],
			false
		);
		for (let j = 0; j < flow.children.length; j++) {
			const box = flow.children[j];
			upgrade_0_1_addBoxesRec(nodes, flowId, flowId, box, j);
		}
	}
	const ret: SaveableNodes = { nodes, version: 1 };
	return ret;
}

function upgrade_0_1_addBoxesRec(
	nodes: Nodes,
	flowId: FlowId,
	parentId: FlowId | BoxId,
	box: OldBox,
	index: number
) {
	const id = newBoxId();
	applyActionBundle(
		nodes,
		[
			{
				tag: 'add',
				parent: parentId,
				id,
				index,
				value: {
					tag: 'box',
					content: box.content,
					flowId,

					placeholder: box.placeholder,
					empty: box.empty,
					crossed: box.crossed
				}
			}
		],
		false
	);
	for (let i = 0; i < box.children.length; i++) {
		upgrade_0_1_addBoxesRec(nodes, flowId, id, box.children[i], i);
	}
}
