import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t, type Locale, type NotionDatabase } from '@brigadir/core';
import { Popup, Button } from './Controls';
import { FormRow } from './FormRow';
import { SecretCard } from './SetupCards';

export function NotionPicker({
	locale,
	value,
	change,
	children,
}: {
	locale: Locale;
	value: string;
	change: (id: string) => void;
	children?: (db: NotionDatabase) => ReactNode;
}) {
	const [databases, set] = useState<NotionDatabase[]>([]);
	const [state, show] = useState<
		'loading' | 'checking' | 'waiting' | 'error' | 'closed' | 'connected' | 'retry'
	>('loading');
	const revision = useRef(0);
	async function load(token?: string) {
		const n = ++revision.current;
		show(token ? 'checking' : 'loading');
		try {
			const result = (await window.brigadir.botAction({
				kind: 'notion',
				...(token ? { token } : {}),
			})) as { databases?: NotionDatabase[]; error?: string };
			if (n !== revision.current) return;
			if (result.databases) {
				set(result.databases);
				show('connected');
			} else show(result.error === 'retry' ? 'retry' : token ? 'error' : 'waiting');
		} catch {
			if (n === revision.current) show('retry');
		}
	}
	useEffect(() => {
		void load();
		return () => {
			revision.current++;
		};
	}, []);
	const selected = databases.find((d) => d.id === value);
	const label = t(locale, 'Database');
	if (state === 'loading') return <FormRow label={label}>{t(locale, 'Loading…')}</FormRow>;
	if (state === 'closed' || state === 'retry')
		return (
			<FormRow
				label={label}
				under={state === 'retry' ? t(locale, 'Could not connect to Notion.') : null}>
				<Button onClick={() => void load()}>
					{t(locale, state === 'closed' ? 'Connect' : 'Retry')}
				</Button>
			</FormRow>
		);
	if (state !== 'connected')
		return (
			<SecretCard
				locale={locale}
				card={{
					id: 'notion',
					kind: 'notionToken',
					type: 'secret',
					state,
					result: t(locale, 'Could not connect to Notion.'),
				}}
				onAnswer={(_, action, token) =>
					action === 'secret' && token
						? void load(token)
						: show(databases.length ? 'connected' : 'closed')
				}
			/>
		);
	return (
		<>
			<FormRow label={label}>
				<Popup
					filled
					header={{ title: label, locale }}
					label={label}
					value={value}
					displayValue={
						selected?.name ??
						t(locale, databases.length ? 'Choose a database' : 'No shared databases')
					}
					options={databases.map((d) => ({ value: d.id, label: d.name }))}
					onChange={change}
				/>
			</FormRow>
			<FormRow label={t(locale, 'Notion')}>
				<Button variant="ghost" onClick={() => void load()}>
					{t(locale, 'Retry')}
				</Button>
				<Button variant="ghost" onClick={() => show('waiting')}>
					{t(locale, 'Replace token…')}
				</Button>
			</FormRow>
			{selected && children?.(selected)}
		</>
	);
}
