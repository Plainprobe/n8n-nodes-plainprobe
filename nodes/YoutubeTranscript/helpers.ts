import type { IDataObject } from 'n8n-workflow';

export const VIDEO_ID = /^[\w-]{11}$/;

/** Returns the 11-character video ID of a YouTube link or ID, or null when it is not a single video. */
export function parseVideoId(value: string): string | null {
	const input = value.trim();
	if (VIDEO_ID.test(input)) return input;

	const match = input.match(
		/^(?:https?:\/\/)?(?:[\w-]+\.)*(youtube\.com|youtube-nocookie\.com|youtu\.be)\/([^?#]*)(?:\?([^#]*))?/i,
	);
	if (!match) return null;

	const [, host, path, query = ''] = match;
	const parts = path.split('/').filter(Boolean);
	let id: string | undefined;
	if (host.toLowerCase() === 'youtu.be') {
		id = parts[0];
	} else if (['shorts', 'live', 'embed', 'v'].includes(parts[0])) {
		id = parts[1];
	} else if (parts[0] === 'watch') {
		id = query
			.split('&')
			.find((pair) => pair.startsWith('v='))
			?.slice(2);
	}
	return id !== undefined && VIDEO_ID.test(id) ? id : null;
}

export function splitList(value: unknown): string[] {
	return String(value ?? '')
		.split(/[,\n]/)
		.map((part) => part.trim())
		.filter(Boolean);
}

const SIMPLE_FIELDS = [
	'videoId',
	'url',
	'status',
	'error',
	'title',
	'channelName',
	'publishDate',
	'durationSeconds',
	'language',
	'captionType',
	'text',
];

/** Keeps the fields most workflows need, plus what the user asked for explicitly. */
export function simplifyRow(row: IDataObject, extraFields: string[]): IDataObject {
	const result: IDataObject = {};
	for (const field of [...SIMPLE_FIELDS, ...extraFields]) {
		if (row[field] !== undefined) result[field] = row[field];
	}
	return result;
}

/** Splits an array into parts of at most `size` elements. */
export function inParts<T>(list: T[], size: number): T[][] {
	const parts: T[][] = [];
	for (let i = 0; i < list.length; i += size) parts.push(list.slice(i, i + size));
	return parts;
}
