/** spec/bots#undo: the channel and `ts` of a message from the link Brigadir kept — a permalink or an `app.slack.com` address. */
export function slackMessageOf(link: string): { channel: string; ts: string } | null {
	const permalink =
			/^https:\/\/(?:[\w-]+\.)*slack\.com\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})(?:\?|$)/.exec(
				link
			),
		app = /^https:\/\/app\.slack\.com\/client\/[A-Z0-9]+\/([A-Z0-9]+)\/(\d{10}\.\d{6})$/.exec(link);
	if (permalink) return { channel: permalink[1]!, ts: permalink[2] + '.' + permalink[3] };
	return app ? { channel: app[1]!, ts: app[2]! } : null;
}
