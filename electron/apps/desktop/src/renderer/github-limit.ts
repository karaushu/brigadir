import { githubLimitReset, t, type Locale } from '@brigadir/core';
import { limitMinutes, rateResetLabel, useRateLimit } from './RateLimit';

/**
 * spec/pull-requests-and-ci#github-limit: a read GitHub's limit stopped names the limit — `GitHub limit · {time}` with the minutes left — and its
 * Retry waits for the reset. The reset comes from the error's text or from a list's `limit`; null once it has passed or for any other error.
 */
export function useGitHubLimit(
	locale: Locale,
	error: string | null | undefined,
	resetsAt?: number | null
): { label: string; title: string } | null {
	const at = resetsAt ?? (error ? githubLimitReset(error) : null),
		active = useRateLimit(at === null ? [] : [{ window: null, resetsAt: at }]);
	return active && at !== null
		? {
				label: t(locale, 'GitHub limit · {time}').replace('{time}', limitMinutes(locale, at)),
				title: rateResetLabel(at, locale),
			}
		: null;
}
