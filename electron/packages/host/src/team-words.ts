import { join } from 'node:path';
import { isTeamTalk, teamReviewBrief, type TaskKey } from '@brigadir/core';
import { readDocument, type SessionStore } from '@brigadir/persistence';

/** spec/team#review: what the person added while the task's agents agreed on a plan, for its reviewers; empty — nothing or no talk. */
export async function teamWords(store: SessionStore, key: TaskKey): Promise<string> {
	const doc = await readDocument(
		join(await store.taskDir(key), 'team.json'),
		16 * 1024 * 1024
	).catch(() => null);
	return Array.isArray(doc?.talks) ? teamReviewBrief(doc.talks.filter(isTeamTalk)) : '';
}
