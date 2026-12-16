import { mkdir } from 'node:fs/promises';
import { atomicJson, readDocument, safePath } from '@brigadir/persistence';
import { isRecord, slotsBetween, type BotGap, type TriggerTiming } from '@brigadir/core';

export type TimedTrigger = TriggerTiming & {
	bot: string;
	id: string;
	name: string;
	checkedUntil: string;
};
// spec/bots#offline. Count the same slots as the scheduler before it consumes them.
export function missedSlots(
	last: number,
	now: number,
	schedules: TimedTrigger[],
	slack: Set<string>
) {
	const gaps = new Map<string, BotGap>();
	if (now - last <= 120000) return gaps;
	for (const s of schedules) {
		const start = Math.max(last, Date.parse(s.checkedUntil));
		for (const due of slotsBetween(s.rule, s.timeZone, start, now - 120001)) {
			const gap: BotGap = gaps.get(s.bot) ?? {
				at: now,
				duration: now - last,
				slack: slack.has(s.bot),
				runs: [],
			};
			gap.runs.push({ trigger: s.id, name: s.name, due });
			gaps.set(s.bot, gap);
		}
	}
	return gaps;
}
export class BotGaps {
	private last = 0;
	private sleepingSince: number | undefined;
	private intervals: { start: number; end: number }[] = [];
	private writes = Promise.resolve();
	private gaps = new Map<string, BotGap>();
	constructor(
		private root: string,
		private changed: () => void
	) {}
	private file() {
		return safePath(this.root, 'bots', 'offline.json');
	}
	view(id: string) {
		return this.gaps.get(id);
	}
	async load(now = Date.now()) {
		const doc = await readDocument(await this.file(), 16000000).catch(() => null);
		if (!doc || typeof doc.last !== 'number') return;
		this.last = doc.last;
		this.interval(doc.last, now);
		if (isRecord(doc.gaps))
			for (const [id, g] of Object.entries(doc.gaps)) {
				if (
					isRecord(g) &&
					typeof g.at === 'number' &&
					typeof g.duration === 'number' &&
					typeof g.slack === 'boolean' &&
					Array.isArray(g.runs) &&
					g.runs.every(
						(r) =>
							isRecord(r) &&
							typeof r.trigger === 'string' &&
							typeof r.name === 'string' &&
							typeof r.due === 'number'
					)
				)
					this.gaps.set(id, g as BotGap);
			}
	}
	private interval(start: number, end: number) {
		if (start && end - start > 120000) this.intervals.push({ start, end });
	}
	// spec/bots#offline. Only startup and an actual sleep can enqueue an offline interval.
	active(now: number) {
		if (this.sleepingSince !== undefined) return Promise.resolve();
		this.last = now;
		return this.save();
	}
	suspend(now: number) {
		this.sleepingSince ??= now;
		this.last = this.sleepingSince;
		return this.save();
	}
	resume(now: number) {
		if (this.sleepingSince !== undefined) this.interval(this.sleepingSince, now);
		this.sleepingSince = undefined;
		return this.active(now);
	}
	private save() {
		const write = this.writes.then(() => this.persist());
		this.writes = write.catch(() => {});
		return write;
	}
	private async persist() {
		await mkdir(await safePath(this.root, 'bots'), { recursive: true, mode: 0o700 });
		await atomicJson(await this.file(), {
			schemaVersion: 1,
			last: this.last,
			gaps: Object.fromEntries(this.gaps),
		});
	}
	async dismiss(at: number) {
		for (const [id, g] of this.gaps) if (g.at === at) this.gaps.delete(id);
		await this.save();
		this.changed();
	}
	async review(read: () => Promise<{ schedules: TimedTrigger[]; slack: Set<string> }>) {
		if (!this.intervals.length) return;
		const { schedules, slack } = await read();
		let changed = false;
		for (const { start, end } of this.intervals.splice(0)) {
			for (const [bot, gap] of missedSlots(start, end, schedules, slack)) {
				this.gaps.set(bot, gap);
				changed = true;
			}
		}
		if (changed) {
			await this.save();
			this.changed();
		}
	}
}
