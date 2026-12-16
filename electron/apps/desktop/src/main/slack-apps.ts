import { brigadirBotId, t, type Locale } from '@brigadir/core';

export class SlackConflict extends Error {
	constructor(
		readonly owner: string,
		locale: Locale
	) {
		super(t(locale, 'This Slack app is connected to {bot}.').replace('{bot}', owner));
	}
}

// spec/bots#slack: both tokens reserve the app, even while a bot is paused.
// Reserve synchronously before writing, so concurrent setup checks cannot both win.
export class SlackApps {
	private claims = new Map<string, { name: string; bot?: string; app?: string }>();
	constructor(
		private locale: () => Locale,
		private displaced?: (id: string) => void
	) {}
	register(id: string, name: string, appId?: string) {
		const existing = this.claims.get(id);
		this.claims.set(id, { ...existing, name, ...(appId ? { bot: appId } : {}) });
	}
	check(id: string, appId: string) {
		if (id === brigadirBotId) return;
		for (const [other, entry] of this.claims)
			if (other !== id && (entry.bot === appId || entry.app === appId))
				throw new SlackConflict(entry.name, this.locale());
	}
	reserve(id: string, key: 'bot' | 'app', appId: string) {
		this.check(id, appId);
		const entry = this.claims.get(id)!;
		if (entry[key] === appId) return;
		entry[key] = appId;
		if (id === brigadirBotId)
			for (const [other, claim] of this.claims)
				if (other !== id && (claim.bot === appId || claim.app === appId)) this.displaced?.(other);
	}
	async save(id: string, key: 'bot' | 'app', appId: string, write: () => Promise<void>) {
		// A failed Brigadir write must not displace a working bot.
		if (id === brigadirBotId) {
			await write();
			this.reserve(id, key, appId);
			return;
		}
		const previous = this.claims.get(id)?.[key];
		this.reserve(id, key, appId);
		try {
			await write();
		} catch (error) {
			const entry = this.claims.get(id);
			if (entry?.[key] === appId) {
				if (previous) entry[key] = previous;
				else delete entry[key];
			}
			throw error;
		}
	}
	release(id: string, key?: 'bot' | 'app') {
		const entry = this.claims.get(id);
		if (key && entry) delete entry[key];
		else this.claims.delete(id);
	}
}
