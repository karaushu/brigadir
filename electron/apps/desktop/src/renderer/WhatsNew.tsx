import { useCallback, useEffect, useState } from 'react';
import {
	nextVersion,
	t,
	whatsNewVersions,
	type ChangeEntry,
	type ChangeKind,
	type ChangeVersion,
	type Locale,
	type MessageKey,
} from '@brigadir/core';
import helmet from './assets/intro-helmet.png';
import { remoteMachine } from './remote-store';
import type { GlyphName } from './ui/Glyph';
import { ListCard, ListRow } from './ui/ListCard';
import { ModalDialog } from './ui/ModalDialog';
import { StatusTile, type StatusTone } from './ui/StatusTile';
import { appChanges } from './whats-new-entries';
import s from './WhatsNew.module.css';

const kinds: Record<ChangeKind, { label: MessageKey; tone: StatusTone }> = {
	new: { label: 'New features', tone: 'accent' },
	improved: { label: 'Improvements', tone: 'green' },
	fixed: { label: 'Fixes', tone: 'amber' },
};
/**
 * spec/architecture-and-platform#whats-new: opens by itself once after an update and from the menu at any time. A window of a remote machine
 * leaves it to the app's own window.
 */
export function useWhatsNew(): [ChangeVersion[] | null, () => void, () => void] {
	const [versions, setVersions] = useState<ChangeVersion[] | null>(null);
	useEffect(() => {
		if (remoteMachine) return;
		void window.brigadir
			.readWhatsNew()
			.then((state) => {
				if (!state.updated) return;
				const unseen = whatsNewVersions(appChanges, state, false);
				if (unseen.length) setVersions(unseen);
				else void window.brigadir.markWhatsNewShown().catch(() => {});
			})
			.catch(() => {});
	}, []);
	const open = useCallback(() => {
		void window.brigadir
			.readWhatsNew()
			.then((state) => setVersions(whatsNewVersions(appChanges, state, true)))
			.catch(() => {});
	}, []);
	const close = useCallback(() => {
		setVersions(null);
		void window.brigadir.markWhatsNewShown().catch(() => {});
	}, []);
	return [versions, open, close];
}
export function WhatsNew({
	locale,
	versions,
	close,
}: {
	locale: Locale;
	versions: ChangeVersion[];
	close(): void;
}) {
	return (
		<ModalDialog
			title={t(locale, 'What’s new')}
			locale={locale}
			close={close}
			width={680}
			top="center"
			data-whats-new>
			{versions.map((item, index) => (
				<Version key={item.version} locale={locale} item={item} first={index === 0} />
			))}
			{!versions.length && <p className={s.none}>{t(locale, 'No changes to show')}</p>}
		</ModalDialog>
	);
}
function Version({
	locale,
	item: { version, entries },
	first,
}: {
	locale: Locale;
	item: ChangeVersion;
	first: boolean;
}) {
	const name = version === nextVersion ? t(locale, 'Next version') : `Brigadir ${version}`;
	const main = entries.filter((entry) => entry.main);
	return (
		<section className={s.version} aria-label={name}>
			{first ? (
				<header className={s.hero}>
					<img src={helmet} alt="" draggable={false} />
					<h3>{name}</h3>
				</header>
			) : (
				<h3 className={s.earlier}>{name}</h3>
			)}
			{main.length > 0 && (
				<ul className={s.main}>
					{main.map((entry) => (
						<li key={entry.en.title}>
							<StatusTile glyph={entry.glyph as GlyphName} />
							<strong>{entry[locale].title}</strong>
							<p>{entry[locale].text}</p>
						</li>
					))}
				</ul>
			)}
			{(Object.keys(kinds) as ChangeKind[]).map((kind) => (
				<Changes
					key={kind}
					locale={locale}
					kind={kind}
					label={kind === 'new' && main.length ? 'Also new' : kinds[kind].label}
					entries={entries.filter((entry) => !entry.main && entry.kind === kind)}
				/>
			))}
		</section>
	);
}
function Changes({
	locale,
	kind,
	label,
	entries,
}: {
	locale: Locale;
	kind: ChangeKind;
	label: MessageKey;
	entries: ChangeEntry[];
}) {
	if (!entries.length) return null;
	return (
		<div className={s.group}>
			<h4>{t(locale, label)}</h4>
			<ListCard>
				{entries.map((entry) => (
					<ListRow
						key={entry.en.title}
						tall
						wrap
						lead={<StatusTile glyph={entry.glyph as GlyphName} tone={kinds[kind].tone} size="m" />}
						title={entry[locale].title}
						detail={entry[locale].text}
					/>
				))}
			</ListCard>
		</div>
	);
}
