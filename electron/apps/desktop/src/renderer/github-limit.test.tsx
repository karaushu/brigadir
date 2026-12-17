import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { githubLimitMessage, type Locale } from '@brigadir/core';
import { useGitHubLimit } from './github-limit';

/** spec/pull-requests-and-ci#github-limit: a read GitHub's limit stopped names the limit with the minutes left, from the error text or a list's `limit`. */
function Probe(props: {
	locale: Locale;
	error: string | null;
	resetsAt: number | null | undefined;
}) {
	const limit = useGitHubLimit(props.locale, props.error, props.resetsAt);
	return <span title={limit?.title}>{limit?.label ?? 'none'}</span>;
}
const shown = (locale: Locale, error: string | null, resetsAt?: number | null) =>
	renderToStaticMarkup(<Probe locale={locale} error={error} resetsAt={resetsAt} />);
/** Half a minute short of `minutes`, so the label rounds up to exactly `minutes`. */
const inMinutes = (minutes: number) => Math.floor(Date.now() / 1000) + minutes * 60 - 30;

it('names the limit from the error text or from a list reset while the reset is ahead', () => {
	const html = shown('en', githubLimitMessage(inMinutes(12)));
	expect(html).toContain('GitHub limit · 12');
	expect(html).toContain('title="Resets in 12 min"');
	expect(shown('en', null, inMinutes(30))).toContain('GitHub limit · 30');
	expect(shown('uk', null, inMinutes(30))).toContain('Ліміт GitHub · 30');
});

it('shows nothing for another error or once the reset has passed', () => {
	expect(shown('en', 'GitHub status could not be read.')).toContain('>none<');
	expect(shown('en', githubLimitMessage(inMinutes(-1)))).toContain('>none<');
	expect(shown('en', null, inMinutes(-1))).toContain('>none<');
	expect(shown('en', null, null)).toContain('>none<');
});
