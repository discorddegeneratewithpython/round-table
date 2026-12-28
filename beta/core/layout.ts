// Where every argument sits: one pass, no screen needed. The screen only draws rows it can see.
import { type Doc, type Arg, kidsOf } from './doc.ts';

export type Cell = { id: string; row: number; col: number; span: number };
export type Layout = { cells: Cell[]; rows: number };

export function layout(doc: Doc, flowId: string): Layout {
	const cells: Cell[] = [];
	let row = 0;
	const place = (arg: Arg) => {
		const cell: Cell = { id: arg.id, row, col: arg.col, span: 1 };
		cells.push(cell);
		const kids = kidsOf(doc, arg.id);
		if (!kids.length) row++;
		else {
			for (const id of kids) place(doc.args.get(id)!);
			cell.span = row - cell.row;
		}
	};
	for (const id of kidsOf(doc, flowId)) place(doc.args.get(id)!);
	return { cells, rows: row };
}
