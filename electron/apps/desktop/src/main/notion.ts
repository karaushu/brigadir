import { mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { atomicJson, readDocument, safePath } from '@brigadir/persistence';
import {
	isRecord,
	isNotionId,
	redactSecrets,
	type Trigger,
	type NotionBaseline,
	type NotionDatabase,
} from '@brigadir/core';

export class NotionAccessLost extends Error {}
type Vault = { seal(value: string): Buffer; open(bytes: Buffer): string };
type Page = { id: string; edited: string; properties: Record<string, string[]>; people: string[] };
function display(value: unknown): string[] {
	if (value == null) return [];
	if (Array.isArray(value)) return value.flatMap(display);
	if (!isRecord(value)) return [String(value)];
	for (const key of ['plain_text', 'name', 'start', 'id'])
		if (typeof value[key] === 'string') return [value[key]];
	if (typeof value.type === 'string') return display(value[value.type]);
	return [JSON.stringify(value)];
}
function page(value: unknown): Page {
	if (
		!isRecord(value) ||
		!isNotionId(value.id) ||
		typeof value.last_edited_time !== 'string' ||
		!Number.isFinite(Date.parse(value.last_edited_time)) ||
		!isRecord(value.properties)
	)
		throw Error('Invalid Notion page');
	const people: string[] = [];
	const properties = Object.fromEntries(
		Object.entries(value.properties).map(([name, p]) => {
			if (!isRecord(p) || typeof p.type !== 'string') throw Error('Invalid Notion property');
			if (p.type === 'people' && Array.isArray(p.people))
				for (const user of p.people)
					if (isRecord(user))
						for (const field of [user.id, user.name])
							if (typeof field === 'string') people.push(field.toLowerCase());
			const values = display(p[p.type]);
			return [name, ['title', 'rich_text'].includes(p.type) ? [values.join('')] : values];
		})
	);
	return {
		id: value.id,
		edited: new Date(value.last_edited_time).toISOString(),
		properties,
		people,
	};
}

// spec/bots#trigger-sources. The cursor is inclusive. Count transitions at that time so returning to a value is a new event.
export function notionChanges(v: Trigger, botName: string, rows: Page[]) {
	const previous = v.baseline?.notion,
		f = v.filters;
	const cursor = rows.reduce(
		(latest, p) => (p.edited > latest ? p.edited : latest),
		previous?.cursor ?? ''
	);
	const revisions: Record<string, number> =
		cursor === previous?.cursor ? { ...previous.revisions } : {};
	const next: NotionBaseline = { cursor, pages: { ...previous?.pages }, revisions };
	const events: { key: string; at: string; notion: { page: string; text: string } }[] = [];
	for (const p of rows) {
		if (p.edited < (previous?.cursor ?? '')) continue;
		const old = next.pages[p.id],
			values = Object.hasOwn(p.properties, f.property ?? '') ? p.properties[f.property!]! : [];
		const allowed =
			!f.filterProperty ||
			(Object.hasOwn(p.properties, f.filterProperty) &&
				p.properties[f.filterProperty]!.includes(f.value ?? ''));
		const assigned = p.people.includes((f.assignee ?? botName).trim().toLowerCase());
		let point: string;
		let matches: boolean;
		if (v.event === 'New page') {
			point = allowed || old === 'seen' ? 'seen' : 'filtered';
			matches = allowed;
		} else if (v.event.startsWith('Assigned')) {
			point = String(assigned);
			matches = allowed && assigned;
		} else {
			const status = v.event === 'Status changed to…';
			point =
				status && !allowed
					? 'filtered'
					: createHash('sha256').update(JSON.stringify(values)).digest('hex');
			matches = allowed && !!old && (!status || values.includes(f.status ?? ''));
		}
		if (old === point) continue;
		next.pages[p.id] = point;
		if (!previous) continue;
		const revision = (p.edited === previous.cursor ? (previous.revisions?.[p.id] ?? 0) : 0) + 1;
		if (p.edited === cursor) revisions[p.id] = revision;
		if (matches)
			events.push({
				key: ['notion', f.database, p.id, p.edited, v.event, point, revision].join('/'),
				at: p.edited,
				notion: { page: p.id, text: redactSecrets(JSON.stringify(p.properties)).slice(0, 8000) },
			});
	}
	return { next, events };
}

export class Notion {
	private retryAt = 0;
	constructor(
		private root: string,
		private vault: () => Vault,
		private request: typeof fetch = fetch,
		private now = Date.now
	) {}
	private file() {
		return safePath(this.root, 'notion', 'token.json');
	}
	private async token() {
		try {
			const doc = await readDocument(await this.file());
			if (typeof doc.sealed === 'string')
				return this.vault().open(Buffer.from(doc.sealed, 'base64'));
		} catch {}
		throw new NotionAccessLost();
	}
	private async api(token: string, path: string, body?: object) {
		if (this.now() < this.retryAt) throw Error('Notion busy');
		const res = await this.request('https://api.notion.com/v1/' + path, {
			headers: {
				Authorization: 'Bearer ' + token,
				'Notion-Version': '2025-09-03',
				'Content-Type': 'application/json',
			},
			redirect: 'error',
			signal: AbortSignal.timeout(30000),
			...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
		}).catch(() => {
			throw Error('Notion unavailable');
		});
		if ([401, 403, 404].includes(res.status)) throw new NotionAccessLost();
		if (res.status === 429)
			this.retryAt = this.now() + 1000 * Math.max(1, Number(res.headers.get('Retry-After')) || 60);
		if (!res.ok) throw Error('Notion unavailable');
		// Neither API diagnostics nor an echoed credential can escape this boundary.
		const data: unknown = JSON.parse((await res.text()).replaceAll(token, '[redacted]'));
		if (!isRecord(data)) throw Error('Invalid Notion response');
		return data;
	}
	private async list(path: string, body: object) {
		const token = await this.token(),
			results: unknown[] = [];
		let cursor: string | undefined;
		do {
			const data = await this.api(token, path, {
				...body,
				...(cursor ? { start_cursor: cursor } : {}),
			});
			if (!Array.isArray(data.results)) throw Error('Invalid Notion result');
			results.push(...data.results);
			if (!data.has_more) break;
			if (typeof data.next_cursor !== 'string' || !data.next_cursor || cursor === data.next_cursor)
				throw Error('Invalid Notion cursor');
			cursor = data.next_cursor;
		} while (cursor);
		return results;
	}
	async connect(token: string) {
		const user = await this.api(token, 'users/me');
		if (!isNotionId(user.id) || user.type !== 'bot') throw new NotionAccessLost();
		const sealed = this.vault().seal(token).toString('base64');
		await mkdir(await safePath(this.root, 'notion'), { recursive: true, mode: 0o700 });
		await atomicJson(await this.file(), { schemaVersion: 1, sealed });
	}
	async databases(): Promise<NotionDatabase[]> {
		const rows = await this.list('search', {
			filter: { property: 'object', value: 'data_source' },
		});
		return rows.flatMap((row) => {
			if (!isRecord(row) || !isNotionId(row.id) || !isRecord(row.properties)) return [];
			const statuses = Object.entries(row.properties).flatMap(([property, p]) =>
				isRecord(p) && isRecord(p.status) ? [{ property, values: display(p.status.options) }] : []
			);
			return [
				{
					id: row.id,
					name: display(row.title).join('') || row.id,
					properties: Object.keys(row.properties),
					statuses,
				},
			];
		});
	}
	async pages(id: string, cursor: string) {
		if (!isNotionId(id)) throw new NotionAccessLost();
		const rows = await this.list('data_sources/' + id + '/query', {
			sorts: [{ timestamp: 'last_edited_time', direction: 'ascending' }],
			...(cursor
				? { filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: cursor } } }
				: {}),
		});
		return rows.map(page);
	}
}
