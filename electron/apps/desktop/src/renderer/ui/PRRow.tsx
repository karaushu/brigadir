import { useState, type ReactNode } from 'react';
import {
	prAge,
	isOpenPR,
	t,
	type PullRequestSummary,
	type Locale,
	type PRChecksState,
} from '@brigadir/core';
import { Glyph } from './Glyph';
import { PRStateGlyph, PRMarkGlyph } from './PRGlyphs';
import { Highlight } from './PanelSearch';
import styles from '../PullRequestPanel.module.css';
export function ChecksGlyph({
	state,
	size = 12,
	locale,
}: {
	state: PRChecksState;
	size?: number;
	locale: Locale;
}) {
	if (state === 'none') return null;
	const label = t(
		locale,
		state === 'pass' ? 'Checks passed' : state === 'fail' ? 'Checks failed' : 'Checks are running'
	);
	return (
		<span className={styles.checks} data-checks={state} title={label} role="img" aria-label={label}>
			<Glyph
				name={state === 'pass' ? 'check-pass' : state === 'fail' ? 'check-fail' : 'check-run'}
				size={size}
			/>
		</span>
	);
}
export const author = (locale: Locale, pr: PullRequestSummary) =>
	pr.mine ? t(locale, 'you') : pr.author;
export function PRRow({
	pr,
	locale,
	selected,
	query,
	repo,
	open,
	menu,
	reason,
	detail,
	expanded,
}: {
	pr: PullRequestSummary;
	locale: Locale;
	selected: boolean;
	query: string;
	/** spec/pull-requests-and-ci#repo-picker: the repo's name first on the second line while the list holds more than one repo. */ repo?:
		string | undefined;
	open(): void;
	/** spec/appearance#evolution-redesign: the row's native menu; the row keeps its hover while it is open. */
	menu(): Promise<void>;
	reason?: ReactNode;
	detail?: ReactNode;
	expanded?: boolean;
}) {
	const [menuOpen, setMenuOpen] = useState(false);
	const showMenu = () => {
		setMenuOpen(true);
		void menu().finally(() => setMenuOpen(false));
	};
	return (
		<button
			type="button"
			className={styles.row}
			data-pr-row={pr.number}
			data-closed={!isOpenPR(pr)}
			data-menu-open={menuOpen || undefined}
			aria-expanded={expanded}
			aria-pressed={expanded === undefined ? selected : undefined}
			onClick={open}
			onContextMenu={(event) => {
				event.preventDefault();
				showMenu();
			}}
			onKeyDown={(event) => {
				if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
					event.preventDefault();
					showMenu();
				}
			}}
			title={pr.title}>
			<PRStateGlyph pr={pr} />
			<span className={styles.copy}>
				<span className={styles.title}>
					<Highlight text={pr.title} query={query} />
				</span>
				<span className={styles.meta}>
					{repo && (
						<>
							<span className={styles.repo} data-pr-repo>
								<Highlight text={repo} query={query} />
							</span>
							{' · '}
						</>
					)}
					#{pr.number} · {reason ?? author(locale, pr) + ' · ' + prAge(locale, pr.updatedAt)}
				</span>
				{detail}
			</span>
			{!reason && <PRMarkGlyph pr={pr} locale={locale} />}
			{!reason && pr.comments > 0 && (
				<span className={styles.comments} title={t(locale, 'Comments')}>
					<Glyph name="bubble" size={11} />
					<span>{pr.comments}</span>
				</span>
			)}
			{isOpenPR(pr) && <ChecksGlyph state={pr.checks} locale={locale} />}
		</button>
	);
}
