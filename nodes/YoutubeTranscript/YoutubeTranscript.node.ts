import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestOptions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { inParts, parseVideoId, simplifyRow, splitList } from './helpers';

const API = 'https://api.apify.com/v2';
const ACTOR = 'plainprobe~youtube-transcript-ai';
const PAGE_SIZE = 200;
const VIDEOS_PER_RUN = 200;

async function api(
	ctx: IExecuteFunctions,
	itemIndex: number,
	options: IHttpRequestOptions,
): Promise<unknown> {
	try {
		return await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'plainprobeApi', {
			json: true,
			...options,
		});
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject, { itemIndex });
	}
}

/** Runs the Actor to the end and returns every row. Apify holds each status request for up to 60 s. */
async function runActor(
	ctx: IExecuteFunctions,
	itemIndex: number,
	input: IDataObject,
): Promise<IDataObject[]> {
	let response = (await api(ctx, itemIndex, {
		method: 'POST',
		url: `${API}/acts/${ACTOR}/runs`,
		qs: { waitForFinish: 60 },
		body: input,
	})) as { data: IDataObject };

	while (['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING'].includes(response.data.status as string)) {
		response = (await api(ctx, itemIndex, {
			method: 'GET',
			url: `${API}/actor-runs/${response.data.id as string}`,
			qs: { waitForFinish: 60 },
		})) as { data: IDataObject };
	}

	const run = response.data;
	if (run.status !== 'SUCCEEDED') {
		throw new NodeOperationError(
			ctx.getNode(),
			`The transcript run ended as ${run.status as string}`,
			{
				itemIndex,
				description:
					`${(run.statusMessage as string) ?? ''} Details: https://console.apify.com/actors/runs/${run.id as string}`.trim(),
			},
		);
	}

	const rows: IDataObject[] = [];
	for (;;) {
		const page = (await api(ctx, itemIndex, {
			method: 'GET',
			url: `${API}/datasets/${run.defaultDatasetId as string}/items`,
			qs: { offset: rows.length, limit: PAGE_SIZE },
		})) as IDataObject[];
		rows.push(...page);
		if (page.length < PAGE_SIZE) return rows;
	}
}

/** Reads the parameters that all operations share. */
function readSettings(ctx: IExecuteFunctions, itemIndex: number) {
	const options = ctx.getNodeParameter('options', itemIndex, {}) as IDataObject;
	const include = (options.include ?? []) as string[];
	const searchTerms = splitList(options.searchTerms);

	const input: IDataObject = {
		preferredLanguages: splitList(options.languages),
		languageFallback: options.languageFallback ?? true,
		includeChunks: include.includes('chunks'),
		includeSegments: include.includes('segments'),
		includeDescription: include.includes('description'),
		includeMarkdown: include.includes('markdown'),
		includeSrt: include.includes('srt'),
		includeVtt: include.includes('vtt'),
		includeTimestampedText: include.includes('timestampedText'),
	};
	if (options.chunkMaxChars !== undefined) input.chunkMaxChars = options.chunkMaxChars;
	if (searchTerms.length) input.searchTerms = searchTerms;

	return {
		input,
		simplify: ctx.getNodeParameter('simplify', itemIndex, true) as boolean,
		extraFields: searchTerms.length ? [...include, 'matches'] : include,
	};
}

export class YoutubeTranscript implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'YouTube Transcript (Plainprobe)',
		name: 'youtubeTranscript',
		icon: {
			light: 'file:../../icons/plainprobe.svg',
			dark: 'file:../../icons/plainprobe.dark.svg',
		},
		group: ['input'],
		version: 1,
		subtitle:
			'={{ { video: "From videos", list: "From a channel or playlist", search: "From a search" }[$parameter["operation"]] }}',
		description: 'Get YouTube transcripts from videos, channels, playlists or searches',
		defaults: { name: 'YouTube Transcript' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'plainprobeApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Transcript', value: 'transcript' }],
				default: 'transcript',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['transcript'] } },
				options: [
					{
						name: 'Get From Channel or Playlist',
						value: 'list',
						description: 'Get the transcripts of the videos of a channel or playlist',
						action: 'Get transcripts from a channel or playlist',
					},
					{
						name: 'Get From Search',
						value: 'search',
						description: 'Get the transcripts of the top results of a YouTube search',
						action: 'Get transcripts from a search',
					},
					{
						name: 'Get From Video',
						value: 'video',
						description: 'Get the transcript of a video',
						action: 'Get the transcript of a video',
					},
				],
				default: 'video',
			},
			{
				displayName: 'Video',
				name: 'video',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. https://www.youtube.com/watch?v=jNQXAC9IVRw',
				description:
					'Link or ID of a video. For several videos, separate them with commas or new lines.',
				displayOptions: { show: { resource: ['transcript'], operation: ['video'] } },
			},
			{
				displayName: 'Channel or Playlist',
				name: 'list',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. https://www.youtube.com/@3blue1brown',
				description: 'Link of a channel or playlist, or the @handle of a channel',
				displayOptions: { show: { resource: ['transcript'], operation: ['list'] } },
			},
			{
				displayName: 'Search Query',
				name: 'query',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. n8n tutorial',
				description: 'What you would type in the YouTube search box',
				displayOptions: { show: { resource: ['transcript'], operation: ['search'] } },
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 1000 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: { show: { resource: ['transcript'], operation: ['list', 'search'] } },
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return a simplified version of the response instead of the raw data',
				displayOptions: { show: { resource: ['transcript'] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: { show: { resource: ['transcript'] } },
				options: [
					{
						displayName: 'Chunk Size',
						name: 'chunkMaxChars',
						type: 'number',
						typeOptions: { minValue: 200, maxValue: 20000 },
						default: 1500,
						description: 'Max characters per chunk. Used when Include contains Chunks for RAG.',
					},
					{
						displayName: 'Find Words',
						name: 'searchTerms',
						type: 'string',
						default: '',
						placeholder: 'e.g. pricing, open source',
						description:
							'Up to 20 words or phrases, separated by commas. Adds every caption line that contains one, with a link to the moment.',
					},
					{
						displayName: 'Include',
						name: 'include',
						type: 'multiOptions',
						options: [
							{
								name: 'Chunks for RAG',
								value: 'chunks',
								description: 'Passages with start, end, chapter and a link to the moment',
							},
							{
								name: 'Description',
								value: 'description',
								description: 'The description of the video',
							},
							{
								name: 'Markdown',
								value: 'markdown',
								description: 'A Markdown document with chapters',
							},
							{
								name: 'Segments',
								value: 'segments',
								description: 'Caption lines with start and duration in seconds',
							},
							{ name: 'SRT File Content', value: 'srt' },
							{
								name: 'Text with Timestamps',
								value: 'timestampedText',
								description: 'One line about every 15 seconds, starting with the time',
							},
							{ name: 'VTT File Content', value: 'vtt' },
						],
						default: [],
						description: 'What to return in addition to the plain text. No extra cost.',
					},
					{
						displayName: 'Languages',
						name: 'languages',
						type: 'string',
						default: '',
						placeholder: 'e.g. en, fr',
						description:
							'Language codes in order of preference. Leave empty to get the language spoken in the video.',
					},
					{
						displayName: 'Memory Name',
						name: 'stateKey',
						type: 'string',
						default: '',
						placeholder: 'e.g. my-channel-monitor',
						description:
							'Videos already returned under this name are skipped and not charged. Useful on a schedule. Letters, digits, dots, dashes and underscores, 64 max.',
						displayOptions: { show: { '/operation': ['list', 'search'] } },
					},
					{
						displayName: 'Published After',
						name: 'publishedAfter',
						type: 'string',
						default: '',
						placeholder: 'e.g. 7 days or 2026-12-01',
						description: 'Skip videos older than this date or age. Skipped videos are not charged.',
						displayOptions: { show: { '/operation': ['list', 'search'] } },
					},
					{
						displayName: 'Return Another Language if Needed',
						name: 'languageFallback',
						type: 'boolean',
						default: true,
						description:
							'Whether to return the original language when none of the requested languages exists. When off, the video comes back with the status language_unavailable, free of charge.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		// One list per input item, so the output order follows the input even when videos share a run.
		const output: INodeExecutionData[][] = items.map(() => []);
		const batches = new Map<
			string,
			{
				settings: ReturnType<typeof readSettings>;
				wanted: Array<{ itemIndex: number; videoId: string }>;
			}
		>();

		const fail = (itemIndex: number, error: Error) => {
			if (!this.continueOnFail()) throw error;
			output[itemIndex] = [{ json: { error: error.message }, pairedItem: { item: itemIndex } }];
		};

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const settings = readSettings(this, i);

				if (operation === 'video') {
					const values = splitList(this.getNodeParameter('video', i));
					if (!values.length) {
						throw new NodeOperationError(this.getNode(), 'The Video field is empty', {
							itemIndex: i,
						});
					}
					const videoIds = values.map((value) => {
						const videoId = parseVideoId(value);
						if (videoId === null) {
							throw new NodeOperationError(this.getNode(), `Not a YouTube video: ${value}`, {
								itemIndex: i,
								description:
									'Use a video link or an 11-character ID. For a channel or a playlist, choose the operation Get From Channel or Playlist.',
							});
						}
						return videoId;
					});
					// Videos with the same settings go into one run: faster than one run per item.
					const key = JSON.stringify(settings);
					const batch = batches.get(key) ?? { settings, wanted: [] };
					batch.wanted.push(...videoIds.map((videoId) => ({ itemIndex: i, videoId })));
					batches.set(key, batch);
					continue;
				}

				const { input, simplify, extraFields } = settings;
				const options = this.getNodeParameter('options', i, {}) as IDataObject;
				const source = (
					this.getNodeParameter(operation === 'list' ? 'list' : 'query', i) as string
				).trim();
				if (!source) {
					throw new NodeOperationError(this.getNode(), 'Nothing to look for: the field is empty', {
						itemIndex: i,
					});
				}
				if (operation === 'list') input.videos = [source];
				else input.searchQueries = [source];
				input.maxVideosPerSource = this.getNodeParameter('limit', i);
				if (options.publishedAfter) input.publishedAfter = options.publishedAfter;
				if (options.stateKey) input.stateKey = options.stateKey;

				const rows = await runActor(this, i, input);
				output[i] = rows.map((row) => ({
					json: simplify ? simplifyRow(row, extraFields) : row,
					pairedItem: { item: i },
				}));
			} catch (error) {
				fail(i, error as Error);
			}
		}

		for (const { settings, wanted } of batches.values()) {
			const uniqueIds = [...new Set(wanted.map(({ videoId }) => videoId))];
			for (const videoIds of inParts(uniqueIds, VIDEOS_PER_RUN)) {
				const part = wanted.filter(({ videoId }) => videoIds.includes(videoId));
				try {
					const rows = await runActor(this, part[0].itemIndex, {
						...settings.input,
						videos: videoIds,
						maxVideosPerSource: 1,
					});
					const byId = new Map(rows.map((row) => [row.videoId as string, row]));
					for (const { itemIndex, videoId } of part) {
						const row = byId.get(videoId) ?? {
							videoId,
							status: 'missing',
							error: { code: 'MISSING', message: 'The run returned no result for this video.' },
						};
						output[itemIndex].push({
							json: settings.simplify ? simplifyRow(row, settings.extraFields) : { ...row },
							pairedItem: { item: itemIndex },
						});
					}
				} catch (error) {
					for (const itemIndex of new Set(part.map((entry) => entry.itemIndex)))
						fail(itemIndex, error as Error);
				}
			}
		}

		return [output.flat()];
	}
}
