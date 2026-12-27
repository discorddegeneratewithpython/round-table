import type { RequestHandler } from './$types';

export const prerender = false;
const types: Record<string, string> = {
	pdf: 'application/pdf',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
const fail = (error: string, status: number) =>
	new Response(JSON.stringify({ error }), {
		status,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
	});

// The original file of a speech, for anyone seated in the round.
export const GET: RequestHandler = async ({ request, url, platform }) => {
	const key = request.headers.get('x-round-code') ?? '';
	const token = request.headers.get('x-round-token') ?? '';
	const id = url.searchParams.get('id') ?? '';
	if (!platform || !/^[0-9A-F]{20}$/.test(key) || !token || !/^[0-9a-f-]{36}$/.test(id))
		return fail('Room expired or access is invalid.', 401);
	const file = await platform.env.ROOMS.getByName(key).file(token, id);
	if ('error' in file) return fail(file.error, file.status);
	return new Response(file.bytes as BodyInit, {
		headers: {
			'content-type':
				types[file.name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream',
			'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(
				/['()*]/g,
				'_'
			)}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'no-store'
		}
	});
};
