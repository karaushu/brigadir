import { useState, type ComponentType, type ReactNode } from 'react';
import { isSlackMemberId, t, type Locale } from '@brigadir/core';
import { Button } from './Controls';
import { TextInput } from './Input';
import styles from './SettingsInline.module.css';

export function SlackPeople({
	Row,
	locale,
	busy,
	people,
	add,
	remove,
	owner,
	limit,
}: {
	Row: ComponentType<{
		label: string;
		children: ReactNode;
		size?: 'm';
		hint?: ReactNode;
		warning?: boolean;
	}>;
	locale: Locale;
	busy: boolean;
	people: string[];
	add(id: string): void;
	remove(id: string): void;
	owner?: string | null;
	limit?: number;
}) {
	const [person, setPerson] = useState('');
	const next = person.trim();
	const members = people.filter((id) => id !== owner);
	const canAdd =
		isSlackMemberId(next) &&
		next.length <= 40 &&
		next !== owner &&
		!members.includes(next) &&
		(!limit || members.length < limit);
	return (
		<>
			{owner !== undefined && <Row label={t(locale, 'You · Owner')}>{owner}</Row>}
			{members.map((id) => (
				<Row size="m" key={id} label={id}>
					<Button disabled={busy} onClick={() => remove(id)} data-slack-person={id}>
						{t(locale, 'Remove')}
					</Button>
				</Row>
			))}

			<Row
				size="m"
				label={t(locale, 'Add person')}
				hint={next && !isSlackMemberId(next) ? t(locale, 'A member ID starts with U.') : null}
				warning={!!next && !isSlackMemberId(next)}>
				<span className={styles.inline}>
					<TextInput
						spellCheck={false}
						placeholder="U0…"
						value={person}
						disabled={busy}
						aria-label={t(locale, 'Add person')}
						onChange={(event) => setPerson(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter' && canAdd) {
								add(next);
								setPerson('');
							}
						}}
						data-slack-add-person
					/>
					<Button
						disabled={busy || !canAdd}
						onClick={() => {
							add(next);
							setPerson('');
						}}>
						{t(locale, 'Add')}
					</Button>
				</span>
			</Row>
		</>
	);
}
