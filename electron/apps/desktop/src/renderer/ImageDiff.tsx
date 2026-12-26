import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
	formatFileSize,
	t,
	type ChangedFile,
	type DiffImage,
	type Locale,
	type TaskKey,
} from '@brigadir/core';
import { Segments } from './ui/Controls';
import styles from './ImageDiff.module.css';

export type ImageView = 'sides' | 'swipe' | 'overlay';
type Side = 'before' | 'after';
type Size = { width: number; height: number };

/** Two different pictures: a new, deleted or only renamed one has a single side and nothing to switch. */
export const comparesImages = (file: Pick<ChangedFile, 'before' | 'after'>) =>
	Boolean(file.before && file.after && file.before !== file.after);

export function ImageViews({
	locale,
	value,
	onChange,
}: {
	locale: Locale;
	value: ImageView;
	onChange(value: ImageView): void;
}) {
	return (
		<div data-image-views>
			<Segments
				fitLabels
				label={t(locale, 'Image comparison')}
				value={value}
				options={[
					{ value: 'sides', label: t(locale, 'Side by side') },
					{ value: 'swipe', label: t(locale, 'Swipe') },
					{ value: 'overlay', label: t(locale, 'Overlay') },
				]}
				onChange={(value) => onChange(value as ImageView)}
			/>
		</div>
	);
}

/** spec/diff-and-review#image-diff: the old and the new look of a changed picture. */
export function ImageDiff({
	task,
	file,
	view,
	locale,
}: {
	task: TaskKey;
	file: ChangedFile;
	view: ImageView;
	locale: Locale;
}) {
	const compares = comparesImages(file),
		sides: Side[] = compares ? ['before', 'after'] : [file.after ? 'after' : 'before'];
	const [images, setImages] = useState<Partial<Record<Side, DiffImage>>>({}),
		[sizes, setSizes] = useState<Partial<Record<Side, Size>>>({}),
		[split, setSplit] = useState(50),
		[opacity, setOpacity] = useState(50);
	const dragging = useRef(false);
	useEffect(() => {
		let live = true;
		for (const side of sides)
			void window.brigadir
				.readDiffImage(task, file.id, side)
				.catch((): DiffImage => ({ state: 'unreadable' }))
				.then((image) => {
					if (live) setImages((current) => ({ ...current, [side]: image }));
				});
		return () => {
			live = false;
		};
	}, [task.projectId, task.id, file.id]);

	const name = (side: Side) => t(locale, side === 'before' ? 'Before' : 'After');
	const picture = (side: Side, style?: CSSProperties) => {
		const image = images[side];
		if (!image) return <div className={styles.waiting} aria-busy />;
		if (image.state !== 'image')
			return (
				<p className={styles.message} role="status">
					{t(
						locale,
						image.state === 'too-large'
							? 'This file is too large to display.'
							: 'The image could not be opened'
					)}
				</p>
			);
		return (
			<img
				className={styles.image}
				data-side={compares ? side : undefined}
				style={style}
				alt={`${name(side)} · ${side === 'before' ? file.oldPath : file.path}`}
				src={image.url}
				draggable={false}
				onLoad={(event) => {
					const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
					setSizes((current) => ({ ...current, [side]: { width, height } }));
				}}
				onError={() => setImages((current) => ({ ...current, [side]: { state: 'unreadable' } }))}
			/>
		);
	};
	const caption = (side: Side) => {
		const image = images[side],
			size = sizes[side];
		return (
			<span className={styles.caption}>
				{[
					compares && name(side),
					size && `${size.width} × ${size.height}`,
					image?.state === 'image' && formatFileSize(locale, image.bytes),
				]
					.filter(Boolean)
					.join(' · ')}
			</span>
		);
	};

	const readable = sides.every((side) => !images[side] || images[side].state === 'image');
	// A side without a picture has nothing to lie over: it stands beside the other with its reason.
	if (!compares || view === 'sides' || !readable)
		return (
			<div className={styles.view} data-image-view="sides" data-alone={!compares || undefined}>
				{sides.map((side) => (
					<figure key={side} className={styles.side}>
						<div className={styles.stage}>{picture(side)}</div>
						<figcaption>{caption(side)}</figcaption>
					</figure>
				))}
			</div>
		);

	const width = Math.max(sizes.before?.width ?? 0, sizes.after?.width ?? 0),
		height = Math.max(sizes.before?.height ?? 0, sizes.after?.height ?? 0),
		ready = Boolean(sizes.before && sizes.after);
	// One scale for both: each takes its own share of the wider one's width.
	const share = (side: Side): CSSProperties =>
		ready ? { width: `${(sizes[side]!.width / width) * 100}%` } : {};
	const follow = (event: React.PointerEvent<HTMLElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		if (box.width)
			setSplit(Math.max(0, Math.min(100, ((event.clientX - box.left) / box.width) * 100)));
	};
	const swipe = view === 'swipe';
	return (
		<div className={styles.view} data-image-view={view}>
			<div className={styles.stage}>
				<div
					className={styles.stack}
					data-ready={ready}
					style={ready ? { width, aspectRatio: `${width} / ${height}` } : undefined}
					onPointerDown={
						swipe
							? (event) => {
									if (event.button !== 0) return;
									event.currentTarget.setPointerCapture(event.pointerId);
									dragging.current = true;
									follow(event);
								}
							: undefined
					}
					onPointerMove={swipe ? (event) => dragging.current && follow(event) : undefined}
					onPointerUp={() => (dragging.current = false)}
					onPointerCancel={() => (dragging.current = false)}>
					<div
						className={styles.layer}
						style={swipe ? { clipPath: `inset(0 ${100 - split}% 0 0)` } : undefined}>
						{picture('before', share('before'))}
					</div>
					<div
						className={styles.layer}
						style={swipe ? { clipPath: `inset(0 0 0 ${split}%)` } : { opacity: opacity / 100 }}>
						{picture('after', share('after'))}
					</div>
					{swipe && ready && (
						<div
							className={styles.line}
							style={{ left: `${split}%` }}
							role="slider"
							tabIndex={0}
							aria-label={t(locale, 'Border between the images')}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(split)}
							onKeyDown={(event) => {
								const next = {
									ArrowLeft: split - 2,
									ArrowRight: split + 2,
									Home: 0,
									End: 100,
								}[event.key];
								if (next === undefined || event.metaKey || event.ctrlKey || event.altKey) return;
								event.preventDefault();
								event.stopPropagation();
								setSplit(Math.max(0, Math.min(100, next)));
							}}
						/>
					)}
				</div>
			</div>
			<div className={styles.captions}>
				{caption('before')}
				{!swipe && (
					<input
						type="range"
						className={styles.opacity}
						min={0}
						max={100}
						value={opacity}
						aria-label={t(locale, 'Visibility of the new image')}
						onChange={(event) => setOpacity(Number(event.currentTarget.value))}
					/>
				)}
				{caption('after')}
			</div>
		</div>
	);
}
