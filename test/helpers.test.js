const test = require('node:test');
const assert = require('node:assert/strict');
const {
	parseVideoId,
	splitList,
	simplifyRow,
	inParts,
} = require('../dist/nodes/YoutubeTranscript/helpers.js');

const ID = 'jNQXAC9IVRw';

test('reads the video ID from every usual link', () => {
	for (const link of [
		ID,
		` https://www.youtube.com/watch?v=${ID} `,
		`https://www.youtube.com/watch?app=desktop&v=${ID}&t=5s`,
		`https://www.youtube.com/watch?v=${ID}&list=PL123`,
		`http://m.youtube.com/watch?v=${ID}#x`,
		`youtube.com/watch?v=${ID}`,
		`https://youtu.be/${ID}?si=abc`,
		`https://www.youtube.com/shorts/${ID}`,
		`https://www.youtube.com/live/${ID}?feature=share`,
		`https://www.youtube-nocookie.com/embed/${ID}`,
	]) {
		assert.equal(parseVideoId(link), ID, link);
	}
});

test('refuses what is not a single video', () => {
	for (const link of [
		'',
		'@3blue1brown',
		'https://www.youtube.com/@3blue1brown',
		'https://www.youtube.com/playlist?list=PL123',
		`https://example.com/watch?v=${ID}`,
		`https://notyoutube.com/watch?v=${ID}`,
		`https://example.com/youtube.com/watch?v=${ID}`,
		'https://www.youtube.com/watch?v=short',
		'https://www.youtube.com/watch',
	]) {
		assert.equal(parseVideoId(link), null, link);
	}
});

test('splits lists on commas and new lines', () => {
	assert.deepEqual(splitList(' en, fr\npt-BR,, '), ['en', 'fr', 'pt-BR']);
	assert.deepEqual(splitList(undefined), []);
});

test('simplified rows keep the status, the text and the requested extras', () => {
	const row = { videoId: ID, status: 'ok', text: 'hi', keywords: ['a'], chunks: [1], srt: 's' };
	assert.deepEqual(simplifyRow(row, ['chunks']), {
		videoId: ID,
		status: 'ok',
		text: 'hi',
		chunks: [1],
	});
});

test('splits long lists into parts', () => {
	assert.deepEqual(inParts([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
