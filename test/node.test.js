// Runs the node against a fake Apify API. Needs n8n-workflow (installed as a peer dependency).
const test = require('node:test');
const assert = require('node:assert/strict');
const { YoutubeTranscript } = require('../dist/nodes/YoutubeTranscript/YoutubeTranscript.node.js');

const A = 'jNQXAC9IVRw';
const B = 'aircAruvnKk';
const defaults = { operation: 'video', simplify: true, options: {} };

function run(
	items,
	{
		rows = (input) => input.videos.map((videoId) => ({ videoId, status: 'ok', text: videoId })),
		statuses = ['SUCCEEDED'],
		continueOnFail = false,
	} = {},
) {
	const inputs = [];
	const queue = [...statuses];
	let dataset = [];
	const reply = () => ({
		data: {
			id: 'run1',
			defaultDatasetId: 'ds1',
			status: queue.length > 1 ? queue.shift() : queue[0],
		},
	});
	const ctx = {
		getInputData: () => items.map(() => ({ json: {} })),
		getNode: () => ({ name: 'YouTube Transcript', type: 'youtubeTranscript', typeVersion: 1 }),
		continueOnFail: () => continueOnFail,
		getNodeParameter: (name, i, fallback) => ({ ...defaults, ...items[i] })[name] ?? fallback,
		helpers: {
			async httpRequestWithAuthentication(credential, options) {
				assert.equal(credential, 'plainprobeApi');
				if (options.method === 'POST') {
					inputs.push(options.body);
					dataset = rows(options.body);
					return reply();
				}
				if (options.url.includes('/datasets/'))
					return dataset.slice(options.qs.offset, options.qs.offset + options.qs.limit);
				return reply();
			},
		},
	};
	return new YoutubeTranscript().execute.call(ctx).then(([out]) => ({ out, inputs }));
}

test('videos with the same settings share one run and keep the input order', async () => {
	const { out, inputs } = await run(
		[{ video: B }, { video: A }, { video: `https://youtu.be/${B}` }],
		{
			rows: (input) => [...input.videos].reverse().map((videoId) => ({ videoId, status: 'ok' })),
		},
	);
	assert.equal(inputs.length, 1);
	assert.deepEqual(inputs[0].videos, [B, A]);
	assert.deepEqual(
		out.map((o) => [o.json.videoId, o.pairedItem.item]),
		[
			[B, 0],
			[A, 1],
			[B, 2],
		],
	);
});

test('different settings use different runs', async () => {
	const { inputs } = await run([{ video: A }, { video: B, options: { languages: 'fr' } }]);
	assert.deepEqual(
		inputs.map((x) => x.preferredLanguages),
		[[], ['fr']],
	);
});

test('waits for a long run, then reads every page of results', async () => {
	const { out } = await run([{ operation: 'list', list: '@c', limit: 450 }], {
		statuses: ['RUNNING', 'RUNNING', 'SUCCEEDED'],
		rows: () => Array.from({ length: 450 }, (_, i) => ({ videoId: String(i), status: 'ok' })),
	});
	assert.equal(out.length, 450);
	assert.equal(new Set(out.map((o) => o.json.videoId)).size, 450);
});

test('channel options reach the Actor', async () => {
	const { inputs } = await run(
		[
			{
				operation: 'list',
				list: ' @c ',
				limit: 3,
				options: { stateKey: 'm', publishedAfter: '7 days', searchTerms: 'a, b' },
			},
		],
		{ rows: () => [] },
	);
	const { videos, maxVideosPerSource, stateKey, publishedAfter, searchTerms } = inputs[0];
	assert.deepEqual(
		{ videos, maxVideosPerSource, stateKey, publishedAfter, searchTerms },
		{
			videos: ['@c'],
			maxVideosPerSource: 3,
			stateKey: 'm',
			publishedAfter: '7 days',
			searchTerms: ['a', 'b'],
		},
	);
});

test('search uses searchQueries', async () => {
	const { inputs } = await run([{ operation: 'search', query: 'n8n tutorial', limit: 2 }], {
		rows: () => [],
	});
	assert.deepEqual(inputs[0].searchQueries, ['n8n tutorial']);
	assert.equal(inputs[0].videos, undefined);
});

test('a channel link in the Video field is refused before any run', async () => {
	await assert.rejects(run([{ video: '@3blue1brown' }]), /Not a YouTube video/);
});

test('a bad item does not stop the others with Continue On Fail', async () => {
	const { out, inputs } = await run([{ video: 'nope' }, { video: A }], { continueOnFail: true });
	assert.equal(inputs.length, 1);
	assert.match(out[0].json.error, /Not a YouTube video/);
	assert.equal(out[1].json.videoId, A);
});

test('a failed run is an error, a video without result is reported', async () => {
	await assert.rejects(run([{ video: A }], { statuses: ['FAILED'] }), /ended as FAILED/);
	const { out } = await run([{ video: A }], { rows: () => [] });
	assert.equal(out[0].json.status, 'missing');
});
