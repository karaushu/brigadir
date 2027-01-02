/**
 * spec/remote-access-and-mobile#phone-task-tools, spec/remote-access-and-mobile#phone-bots: the PR's comment box and a bot chat's field — the phone composer's island (`ui/Island`, rule 17) in one
 * row: the field and Send (Stop while the bot answers). A reply to a thread says whom it answers and can be let go of with ×.
 * spec/remote-access-and-mobile#phone-bot-context: a message to a bot also has the paperclip; what it adds stands over the text, and the
 * buttons then take their own row.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t, type AttachmentHolder, type Locale, type MessageKey } from '@brigadir/core';
import { useMobile } from '../store';
import { openSheet, useRouter } from '../router';
import { Icon } from '../ui/Icon';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { AttachMenu, MenuRow, Thumbs, useAttach } from './Attach';
import { ContextSheet } from './ContextSheet';
import {
	itemToken,
	messageText,
	withItem,
	type ContextItem,
	type ContextTab,
} from './message-context';
import island from '../ui/Island.module.css';
import c from './Composer.module.css';
import s from './CommentBox.module.css';

/** What a message to a bot can carry besides its text. */
export type BoxContext = {
	/** Who keeps the files; a chat that does not exist yet is made for the first one. */
	holder(): Promise<AttachmentHolder>;
	/** The only projects the bot sees; null — all. */ only: readonly string[] | null;
	/** The coordinator of one project names no projects. */ projects: boolean;
	/** «Ask a bot»: what the message starts with. */ start?: readonly ContextItem[];
};
const itemGlyph: Record<ContextItem['kind'], GlyphName> = {
	task: 'tasks',
	pr: 'pr-branch',
	project: 'folder',
};
const itemKind: Record<ContextItem['kind'], MessageKey> = {
	task: 'Task',
	pr: 'PR',
	project: 'Project',
};
const nobody = () => Promise.reject(new Error('No holder'));
export function CommentBox({
	locale,
	placeholder,
	disabled,
	replyTo,
	cancelReply,
	label = 'Send the comment',
	stop,
	draft,
	context,
	send,
}: {
	locale: Locale;
	placeholder: string;
	disabled: boolean;
	/** What the button says. */
	label?: MessageKey;
	/** The bot answers: the button stops it. With `steers` a typed message can go meanwhile. */
	stop?: { steers: boolean; run(): void } | undefined;
	/** Text to go on with, put in the field with the cursor after it; a new object each time. */ draft?: {
		text: string;
	} | null;
	context?: BoxContext | undefined;
	/** The author a reply answers; null — a comment on the PR. */
	replyTo: string | null;
	cancelReply(): void;
	send(text: string, attachments: string[]): Promise<boolean>;
}) {
	const [text, setText] = useState(''),
		[items, setItems] = useState<ContextItem[]>(() => [...(context?.start ?? [])]),
		[menu, setMenu] = useState(false),
		[sending, setSending] = useState(false);
	const field = useRef<HTMLTextAreaElement>(null),
		root = useRef<HTMLDivElement>(null),
		{ sheet } = useRouter(),
		pulls = useMobile((state) => state.modules.prs),
		attach = useAttach(context?.holder ?? nobody);
	useEffect(() => {
		if (!draft) return;
		setText(draft.text);
		field.current?.focus();
	}, [draft]);
	const filled = text.trim().length > 0 || items.length > 0 || attach.picked.length > 0,
		over = items.length > 0 || attach.picked.length > 0 || attach.uploading > 0 || attach.failed;
	const open = (tab: ContextTab) => () => {
		setMenu(false);
		openSheet({ kind: 'context', tab });
	};
	const screen = root.current?.closest('[data-screen]');
	return (
		<div
			ref={root}
			className={`${c.wrap} ${s.foot}`}
			data-comment-box
			data-reply={replyTo ?? undefined}>
			<div className={`${island.island} ${s.island}`} data-line data-over={over || undefined}>
				{over && (
					<div className={s.over}>
						{items.map((item) => (
							<div key={itemToken(item)} className={s.item} data-context-item={item.kind}>
								<Glyph name={itemGlyph[item.kind]} size={16} />
								<span className={s.two}>
									<b className="ell">
										{item.kind === 'pr' ? `#${item.number} ${item.title}` : item.title}
									</b>
									<small className="ell">
										{t(locale, itemKind[item.kind])}
										{item.kind !== 'project' && ` · ${item.project}`}
									</small>
								</span>
								<button
									type="button"
									className={s.remove}
									aria-label={`${t(locale, 'Remove')} ${item.title}`}
									onClick={() => setItems((list) => list.filter((other) => other !== item))}>
									<Icon name="close" size={16} />
								</button>
							</div>
						))}
						<Thumbs attach={attach} locale={locale} />
					</div>
				)}
				{replyTo && (
					<button
						type="button"
						className={`${c.attach} ${s.first}`}
						aria-label={t(locale, 'Cancel the reply')}
						onClick={cancelReply}>
						<Icon name="x2" size={20} />
					</button>
				)}
				{context && (
					<button
						type="button"
						className={`${c.attach} ${s.first}`}
						aria-label={t(locale, 'Task, PR, photo or file')}
						aria-expanded={menu}
						data-attach
						disabled={disabled || sending}
						onClick={() => setMenu(true)}>
						<Glyph name="paperclip" size={19} />
					</button>
				)}
				<textarea
					ref={field}
					className={`${c.field} ${s.field}`}
					rows={1}
					value={text}
					disabled={disabled || sending}
					aria-label={placeholder}
					placeholder={placeholder}
					onChange={(event) => setText(event.target.value)}
				/>
				{stop && !(stop.steers && filled) ? (
					<button
						type="button"
						className={`${island.send} ${s.last}`}
						aria-label={t(locale, 'Stop')}
						data-stop
						disabled={disabled}
						onClick={stop.run}>
						<Icon name="stop" size={18} />
					</button>
				) : (
					<button
						type="button"
						className={`${island.send} ${s.last}`}
						data-idle={!filled || undefined}
						aria-label={t(locale, label)}
						disabled={disabled || sending || !filled || attach.uploading > 0}
						data-comment-send
						onClick={() => {
							const files = attach.picked.map((item) => item.attachment.id);
							setSending(true);
							void send(messageText(items, files, text), files)
								.then((ok) => {
									if (!ok) return;
									setText('');
									setItems([]);
									attach.clear();
								})
								.finally(() => setSending(false));
						}}>
						<Glyph name="send-plane" size={19} />
					</button>
				)}
			</div>
			{context && attach.inputs}
			{context && menu && (
				<AttachMenu attach={attach} locale={locale} close={() => setMenu(false)}>
					<MenuRow
						icon={<Glyph name="tasks" size={20} />}
						title={t(locale, 'Task')}
						run={open('task')}
					/>
					{pulls && (
						<MenuRow
							icon={<Glyph name="pr-branch" size={20} />}
							title={t(locale, 'PR')}
							run={open('pr')}
						/>
					)}
					{context.projects && (
						<MenuRow
							icon={<Glyph name="folder" size={20} />}
							title={t(locale, 'Project')}
							run={open('project')}
						/>
					)}
				</AttachMenu>
			)}
			{context &&
				sheet?.kind === 'context' &&
				screen &&
				createPortal(
					<ContextSheet
						start={sheet.tab}
						only={context.only}
						projects={context.projects}
						locale={locale}
						add={(item) => setItems((list) => withItem(list, item))}
					/>,
					screen
				)}
		</div>
	);
}
