/**
 * spec/remote-access-and-mobile#phone-chat, spec/remote-access-and-mobile#phone-bot-context: what the phone adds to a message — the
 * paperclip's menu (camera, photo, file, and what the host puts over them), and the files on their way as thumbnails.
 */
import { useRef, useState, type ReactNode } from 'react';
import { t, type AttachmentHolder, type Locale, type PromptAttachment } from '@brigadir/core';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Loading';
import s from './Composer.module.css';

type Picked = { attachment: PromptAttachment; url: string };
/** Large photos shrink to 2048 px on the long side: a phone's camera writes 12 MP and the upload limit is 10 MB. */
async function shrink(file: File): Promise<{ name: string; bytes: Uint8Array; image: boolean }> {
	const image = file.type.startsWith('image/');
	if (image && file.size > 1_500_000 && typeof createImageBitmap === 'function') {
		try {
			const bitmap = await createImageBitmap(file),
				scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height)),
				canvas = document.createElement('canvas');
			canvas.width = Math.round(bitmap.width * scale);
			canvas.height = Math.round(bitmap.height * scale);
			canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			const blob = await new Promise<Blob | null>((done) =>
				canvas.toBlob(done, 'image/jpeg', 0.85)
			);
			if (blob)
				return {
					name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
					bytes: new Uint8Array(await blob.arrayBuffer()),
					image: true,
				};
		} catch {
			// The original goes as it is.
		}
	}
	return { name: file.name || 'photo.jpg', bytes: new Uint8Array(await file.arrayBuffer()), image };
}
/** The message's files: `holder` keeps them (a chat that does not exist yet is made for the first one). */
export function useAttach(holder: () => Promise<AttachmentHolder>) {
	const [picked, setPicked] = useState<Picked[]>([]),
		[uploading, setUploading] = useState(0),
		[failed, setFailed] = useState(false);
	const camera = useRef<HTMLInputElement>(null),
		photo = useRef<HTMLInputElement>(null),
		file = useRef<HTMLInputElement>(null);
	/**
	 * Shrinking and sending a photo takes seconds: a pending thumbnail shows each file on its way, and a file the machine
	 * refused (too large, too many, the link dropped) says so under the thumbnails instead of vanishing.
	 */
	const attach = async (input: HTMLInputElement) => {
		const files = [...(input.files ?? [])].slice(0, 10 - picked.length);
		// The same file chosen again is a change too.
		input.value = '';
		setFailed(false);
		setUploading((count) => count + files.length);
		for (const item of files) {
			try {
				const { name, bytes, image } = await shrink(item);
				const attachment = await window.brigadir.uploadAttachment(
					await holder(),
					name,
					bytes,
					image
				);
				setPicked((list) => [...list, { attachment, url: URL.createObjectURL(item) }]);
			} catch {
				setFailed(true);
			} finally {
				setUploading((count) => count - 1);
			}
		}
	};
	return {
		picked,
		uploading,
		failed,
		clear() {
			for (const item of picked) URL.revokeObjectURL(item.url);
			setPicked([]);
		},
		remove(item: Picked) {
			URL.revokeObjectURL(item.url);
			setPicked((list) => list.filter((other) => other !== item));
		},
		pick: {
			camera: () => camera.current?.click(),
			photo: () => photo.current?.click(),
			file: () => file.current?.click(),
		},
		inputs: (
			<>
				<input
					ref={camera}
					hidden
					type="file"
					accept="image/*"
					capture="environment"
					onChange={(event) => void attach(event.currentTarget)}
				/>
				<input
					ref={photo}
					hidden
					type="file"
					accept="image/*"
					multiple
					onChange={(event) => void attach(event.currentTarget)}
				/>
				<input
					ref={file}
					hidden
					type="file"
					multiple
					data-file-input
					onChange={(event) => void attach(event.currentTarget)}
				/>
			</>
		),
	};
}
export type Attach = ReturnType<typeof useAttach>;

/** The files over the text, each with its ×. */
export function Thumbs({ attach, locale }: { attach: Attach; locale: Locale }) {
	return (
		<>
			{(attach.picked.length > 0 || attach.uploading > 0) && (
				<div className={s.thumbs} data-thumbs>
					{attach.picked.map((item) => (
						<div key={item.attachment.id} className={s.thumb}>
							{item.attachment.kind === 'image' ? (
								<img src={item.url} alt={item.attachment.name} />
							) : (
								<span className={`ell ${s.fileName}`}>{item.attachment.name}</span>
							)}
							<button
								type="button"
								className={s.remove}
								aria-label={`${t(locale, 'Remove')} ${item.attachment.name}`}
								onClick={() => attach.remove(item)}>
								<Icon name="close" size={12} />
							</button>
						</div>
					))}
					{Array.from({ length: attach.uploading }, (_, index) => (
						<div
							key={`uploading-${index}`}
							className={s.thumb}
							data-uploading
							role="status"
							aria-label={t(locale, 'Attaching')}>
							<Spinner />
						</div>
					))}
				</div>
			)}
			{attach.failed && (
				<p className={s.attachError} role="alert" data-attach-error>
					{t(locale, 'The files could not be attached. Check the attachment limits.')}
				</p>
			)}
		</>
	);
}
/** The composer's menu over its island, closed by a tap beside it. */
export function ComposerMenu({
	kind,
	label,
	close,
	children,
}: {
	kind: 'send' | 'attach';
	label: string;
	close(): void;
	children: ReactNode;
}) {
	return (
		<>
			<div className={s.menuScrim} onClick={close} aria-hidden="true" />
			<div className={s.menu} data-menu={kind} role="menu" aria-label={label}>
				{children}
			</div>
		</>
	);
}
export function MenuRow({
	icon,
	title,
	sub,
	run,
}: {
	icon: ReactNode;
	title: string;
	sub?: string;
	run(): void;
}) {
	return (
		<button type="button" role="menuitem" className={s.item} onClick={run}>
			{icon}
			<span className={s.two}>
				{sub === undefined ? (
					title
				) : (
					<>
						<span>{title}</span>
						<small>{sub}</small>
					</>
				)}
			</span>
		</button>
	);
}
/** The paperclip's menu; `children` stand over the camera, the photos and the files. */
export function AttachMenu({
	attach,
	locale,
	close,
	children,
}: {
	attach: Attach;
	locale: Locale;
	close(): void;
	children?: ReactNode;
}) {
	const run = (pick: () => void) => () => {
		pick();
		close();
	};
	return (
		<ComposerMenu
			kind="attach"
			label={t(locale, children ? 'Task, PR, photo or file' : 'Add a photo or file')}
			close={close}>
			{children && (
				<>
					{children}
					<div className={s.gap} role="separator" />
				</>
			)}
			<MenuRow
				icon={<Icon name="camera" size={20} />}
				title={t(locale, 'Take photo')}
				run={run(attach.pick.camera)}
			/>
			<MenuRow
				icon={<Icon name="photo" size={20} />}
				title={t(locale, 'Choose photo')}
				run={run(attach.pick.photo)}
			/>
			<MenuRow
				icon={<Icon name="file" size={20} />}
				title={t(locale, 'Choose file')}
				run={run(attach.pick.file)}
			/>
		</ComposerMenu>
	);
}
