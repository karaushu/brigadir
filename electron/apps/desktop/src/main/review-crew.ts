import {
	crewAgentsPerNodeLimit,
	crewIssues,
	resolveCrew,
	templateLookup,
	type AgentProvider,
	type CrewLibrary,
	type CrewSpec,
	type CrewSpecAgent,
	type ProjectReviewNotes,
} from '@brigadir/core';
/**
 * spec/pull-requests-and-ci#review-crew: a PR review by a crew. The PR's agent hires the crew's reviewers, gives each the whole PR, merges what they
 * found and leaves each finding once with `pr_comment`.
 */
export function resolveReviewCrew(
	library: CrewLibrary,
	templateId: string,
	defaultProvider: AgentProvider
): CrewSpec {
	const template = library.crews.find((item) => item.id === templateId);
	if (!template) throw new Error('The crew template is unavailable');
	const lookup = templateLookup(library.agents),
		issues = crewIssues(template, lookup);
	if (issues.length) throw new Error(issues[0]!.message);
	const crew = resolveCrew(template, { lookup, defaultProvider });
	if (!crew.root.agents.length) throw new Error('The crew has no reviewers');
	return crew;
}
/** The reviewers of the chosen crew beside the roles the PR's agent hires from; a role of the same name gives way to the crew's. */
export function withReviewers(
	roles: readonly CrewSpecAgent[],
	reviewers: readonly CrewSpecAgent[]
): CrewSpecAgent[] {
	const names = new Set(reviewers.map((item) => item.name)),
		ids = new Set(reviewers.map((item) => item.id));
	return [
		...reviewers.map((item) => ({ ...item, zone: [], checkedBy: [], agents: [] })),
		...roles.filter((role) => !names.has(role.name) && !ids.has(role.id)),
	].slice(0, crewAgentsPerNodeLimit);
}
/** English by rule 12: a review with a crew — the PR's agent hires each reviewer and merges what they found. */
export function hireReviewers(reviewers: readonly CrewSpecAgent[]) {
	if (!reviewers.length) return '';
	const names = reviewers.map((item) => item.name);
	return `\n\nThe person chose reviewers for this review: ${names.map((name) => `\`${name}\``).join(', ')}. Hire all of them now in one hire_workers call, one part each with its name as the role. Give each the whole pull request to review on its own, with the merge base and the command that shows the diff; do not split the files between them. Pass the notes and instructions below word for word into each prompt. When their reports are back, merge the findings that are the same, settle disagreements by reading the code, drop what does not hold and leave each remaining finding once; the last line of its body names who found it, like \`— ${names.join(', ')}\`.`;
}

/**
 * spec/pull-requests-and-ci#review-launch, spec/pull-requests-and-ci#review-notes: what a review prompt ends with — the project's notes (its text, or REVIEW.md
 * read at the merge base), then the person's instructions for this review as typed. Empty when there is neither.
 */
export function reviewGuidance(
	projectNotes: ProjectReviewNotes | undefined,
	notes: string,
	repo: string,
	mergeBase: string
) {
	const parts = [
		projectNotes?.source === 'text' ? `Review notes of this project:\n${projectNotes.text}` : '',
		projectNotes?.source === 'file'
			? `This project keeps its review notes in REVIEW.md: read it at the merge base with \`git -C ${repo} show ${mergeBase}:REVIEW.md\` and follow it. If there is no such file, go on without it.`
			: '',
		notes.trim() ? `Instructions from the person for this review:\n${notes}` : '',
	].filter(Boolean);
	return parts.length ? `\n\n${parts.join('\n\n')}` : '';
}
