/**
 * spec/remote-access-and-mobile#phone-bot-context: a person's message in a chat with a bot — its tasks, pull requests, projects and bots
 * as pills, its pictures as thumbnails, the rest as text. A tap on a task or a pull request opens it.
 */
import type { ReactNode } from 'react';
import {
	promptDisplayText,
	promptParts,
	samePR,
	type AttachmentHolder,
	type Locale,
	type PromptAttachment,
	type PromptContext,
	type PromptToken,
} from '@brigadir/core';
import { botName } from '../../renderer/bots-data';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { Thumbnail, useThumbnail } from '../../renderer/ui/Thumbnail';
import { navigate } from '../router';
import { useMobile } from '../store';
import s from './PromptPills.module.css';

export function PromptPills({
	text,
	attachments = [],
	context = [],
	holder,
	locale,
}: {
	text: string;
	attachments?: readonly PromptAttachment[] | undefined;
	context?: readonly PromptContext[] | undefined;
	holder: AttachmentHolder;
	locale: Locale;
}) {
	const { tasks = [], projects = [] } = useMobile((state) => state.workspace) ?? {},
		bots = useMobile((state) => state.bots)?.bots ?? [],
		prs = useMobile((state) => state.modules.prs);
	const pill = (key: number, glyph: GlyphName, label: string, run?: (() => void) | false) => {
		const inside = (
			<>
				<Glyph name={glyph} size={13} />
				<span className="ell">{label}</span>
			</>
		);
		return run ? (
			<button key={key} type="button" className={s.pill} data-pill={glyph} onClick={run}>
				{inside}
			</button>
		) : (
			<span key={key} className={s.pill} data-pill={glyph}>
				{inside}
			</span>
		);
	};
	const piece = (token: PromptToken, raw: string, key: number): ReactNode => {
		if (token.kind === 'task') {
			const task = tasks.find((item) => item.id === token.id),
				sent = context.find((item) => item.kind === 'task' && item.id === token.id);
			return pill(
				key,
				task?.crew ? 'helmet' : 'person',
				task?.title ?? sent?.title ?? token.id,
				!!task && (() => navigate({ screen: 'task', projectId: task.projectId, taskId: task.id }))
			);
		}
		if (token.kind === 'pr') {
			const sent = context.find((item) => item.kind === 'pr' && samePR(item, token)),
				{ projectId, scopeId, number } = token;
			return pill(
				key,
				'pr-branch',
				sent ? `#${number} ${sent.title}` : `#${number}`,
				prs && (() => navigate({ screen: 'pr', projectId, scopeId, number }))
			);
		}
		if (token.kind === 'project')
			return pill(key, 'folder', projects.find((item) => item.id === token.id)?.name ?? token.id);
		if (token.kind === 'bot') {
			const bot = bots.find((item) => item.bot.id === token.id)?.bot;
			return pill(key, 'bots', bot ? botName(bot, locale) : token.id);
		}
		if (token.kind === 'attachment') {
			const item = attachments.find((entry) => entry.id === token.id);
			if (item?.kind === 'image') return <Picture key={key} holder={holder} item={item} />;
			return item && pill(key, 'file', promptDisplayText(raw, attachments).slice(1));
		}
		return promptDisplayText(raw);
	};
	return (
		<>
			{promptParts(text).map((part, index) =>
				part.kind === 'text' ? part.text : piece(part.token, part.raw, index)
			)}
		</>
	);
}
function Picture({ holder, item }: { holder: AttachmentHolder; item: PromptAttachment }) {
	const thumb = useThumbnail(holder, item);
	return (
		<span className={s.picture} role="img" aria-label={item.name}>
			{thumb.src && <Thumbnail src={thumb.src} />}
		</span>
	);
}
