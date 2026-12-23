# n8n-nodes-plainprobe

This is an n8n community node. It gets YouTube transcripts in your n8n workflows: from videos, whole channels, playlists or a search, as plain text, timestamps, subtitles or chunks ready for RAG.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

The node runs our Actor [YouTube Transcript for AI](https://apify.com/plainprobe/youtube-transcript-ai) on Apify, with your own Apify token. We make both. It is not affiliated with YouTube, n8n or Apify.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Price](#price) · [Usage](#usage) · [Compatibility](#compatibility)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n documentation and enter `n8n-nodes-plainprobe`. This works on a self-hosted n8n. n8n Cloud only offers community nodes verified by n8n, and this one is not verified yet.

## Operations

| Operation | What you give | What you get |
|---|---|---|
| Get From Video | A link or an ID, or several separated by commas | One item per video |
| Get From Channel or Playlist | A link or an `@handle`, and a limit | One item per video, newest first for a channel |
| Get From Search | A search query, and a limit | One item per video found |

Under **Options**:

- **Include**: chunks, segments, SRT, VTT, Markdown, text with timestamps or the video description, at no extra cost.
- **Languages**: codes in order of preference. Left out, you get the language spoken in the video.
- **Find Words**: every caption line that contains a word, with a link to the moment.
- **Published After** and **Memory Name**: for channels and searches, skip old videos or those you already have.

The node can also be a tool of the n8n AI Agent: the agent gives the video link and reads the transcript.

## Credentials

1. Create a free account on [Apify](https://console.apify.com/sign-up).
2. Copy your API token from [Settings > API & Integrations](https://console.apify.com/settings/integrations).
3. In n8n, create a credential **Plainprobe (Apify Token) API** and paste the token. n8n tests it when you save.

The token goes only to `api.apify.com`.

## Price

The node is free. The Actor charges your Apify account $2 per 1,000 transcripts on the Apify free plan, less on paid plans. A video without a transcript is not charged. The [Actor page](https://apify.com/plainprobe/youtube-transcript-ai/pricing) has the current price.

## Usage

### Check the status

Each item has a `status`. It is `ok` when there is a transcript. Otherwise it gives the reason, such as `no_captions`, `private`, `unavailable` or `blocked`, and `error.message` explains it. The workflow does not stop for one missing video, so put an **If** node after this one:

`{{ $json.status }}` is equal to `ok`

### Output

Simplified output for one video (`text` shortened):

```json
{
  "videoId": "jNQXAC9IVRw",
  "url": "https://www.youtube.com/watch?v=jNQXAC9IVRw",
  "status": "ok",
  "error": null,
  "title": "Me at the zoo",
  "channelName": "jawed",
  "publishDate": "2005-04-23T20:31:52-07:00",
  "durationSeconds": 19,
  "language": "en",
  "captionType": "manual",
  "text": "All right, so here we are, in front of the elephants the cool thing…"
}
```

Turn **Simplify** off to also get views, keywords, chapters, available languages and more.

### Example: new videos of a channel, every day

1. **Schedule Trigger**, once a day.
2. **YouTube Transcript**: operation *Get From Channel or Playlist*, the channel link, limit 10. In Options, add *Memory Name* with a name of your choice.
3. **If** `status` is `ok`, then your AI node, email or database.

With a memory name, a video that was already returned is skipped and not charged again.

### Example: transcripts for a vector store

In Options, choose *Include > Chunks for RAG*, then split `chunks` with a **Split Out** node. Each chunk has `text`, `start`, `end`, `chapter` and a `url` that opens the video at that moment.

### Many videos

Send one item per video. Items with the same settings share one run (up to 200 videos), so do not add a loop around the node.

## Compatibility

Tested with n8n 2.50.18 (Node.js 24) and 1.123.11 (Node.js 22): video lists, channels, searches, missing videos, and as a tool of an AI Agent.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Documentation of the Actor](https://apify.com/plainprobe/youtube-transcript-ai)
- [Report a problem](https://github.com/Plainprobe/n8n-nodes-plainprobe/issues)

## License

[MIT](LICENSE.md)
