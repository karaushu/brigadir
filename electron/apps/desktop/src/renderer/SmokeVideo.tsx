import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
	smokeCounts,
	t,
	type AgentTask,
	type Locale,
	type SessionEvent,
	type SmokeStep,
	type SmokeVideo,
} from '@brigadir/core';
import { ChatCard } from './ui/ChatCard';
import { IconButton } from './ui/Controls';
import { Glyph, type GlyphName } from './ui/Glyph';
import { ModalDialog } from './ui/ModalDialog';
import { toastError } from './ui/Toast';
import { drawFrame, encodeSmokeVideo, frameAt } from './smoke-video-file';
import styles from './SmokeVideo.module.css';

type Report = Extract<SessionEvent, { kind: 'smoke.reported' }>;
export const stepGlyph: Record<SmokeStep['result'], GlyphName> = {
	passed: 'check-pass',
	failed: 'agent-failed',
	unchecked: 'check-skipped',
};
export const stepTone = { passed: 'green', failed: 'red', unchecked: undefined } as const;
/** `0:52`, a moment of the video. */
const clock = (ms: number) => {
	const seconds = Math.floor(ms / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
/** When each step begins in the video; null — the agent did not say. The first step begins with the run. */
export function stepTimes(steps: readonly SmokeStep[], durationMs: number): (number | null)[] {
	return steps.map((step, index) =>
		step.atMs === undefined ? (index === 0 ? 0 : null) : Math.min(step.atMs, durationMs)
	);
}
/** The step that runs at `at`: the last one that began by then. */
export function stepAt(times: readonly (number | null)[], at: number): number | null {
	let found: number | null = null;
	times.forEach((time, index) => {
		if (time !== null && time <= at && (found === null || time >= times[found]!)) found = index;
	});
	return found;
}
/** Where the video opens: the first failed step that has a time, else the start. */
export function openingTime(steps: readonly SmokeStep[], durationMs: number): number {
	const times = stepTimes(steps, durationMs),
		failed = steps.findIndex((step, index) => step.result === 'failed' && times[index] !== null);
	return failed < 0 ? 0 : times[failed]!;
}
/** The rows of the chat mount and unmount as it scrolls: what a run answered and where the person left its video outlive the row. */
const known = new Map<string, SmokeVideo | null>(),
	left = new Map<string, number>();
/** spec/smoke-run#video: the run's kept video; null while it is read and when there is none. */
export function useSmokeVideo(task: AgentTask | undefined, id: string): SmokeVideo | null {
	const [video, setVideo] = useState(() => known.get(id) ?? null);
	const projectId = task?.projectId,
		taskId = task?.id;
	useEffect(() => {
		if (!projectId || !taskId || known.has(id)) return;
		let live = true;
		// A phone or a browser is refused the video: the report stays as text.
		void (async () => window.brigadir.readSmokeVideo({ projectId, id: taskId }, id))().then(
			(value) => {
				known.set(id, value);
				if (live) setVideo(value);
			},
			() => {}
		);
		return () => {
			live = false;
		};
	}, [projectId, taskId, id]);
	return video;
}
const cached = 32;
type Playback = {
	video: SmokeVideo;
	at: number;
	playing: boolean;
	seek(at: number): void;
	toggle(): void;
	frame(index: number): Promise<ImageBitmap>;
};
function usePlayback(task: AgentTask, id: string, video: SmokeVideo, opening: number): Playback {
	const [at, setAt] = useState(() => left.get(id) ?? opening),
		[playing, setPlaying] = useState(false),
		clockAt = useRef(at),
		pictures = useRef(new Map<number, Promise<ImageBitmap>>());
	const { projectId, id: taskId } = task,
		{ durationMs } = video;
	const move = useCallback(
		(next: number) => {
			clockAt.current = next;
			left.set(id, next);
			setAt(next);
		},
		[id]
	);
	useEffect(() => {
		if (!playing) return;
		let handle = 0,
			before = performance.now();
		const tick = (now: number) => {
			// Ten pictures a second are more than a recording has.
			if (now - before >= 100) {
				const next = Math.min(durationMs, clockAt.current + now - before);
				before = now;
				move(next);
				if (next >= durationMs) return setPlaying(false);
			}
			handle = requestAnimationFrame(tick);
		};
		handle = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(handle);
	}, [playing, durationMs, move]);
	const frame = useCallback(
		(index: number) => {
			const map = pictures.current;
			let picture = map.get(index);
			if (picture) map.delete(index);
			else {
				picture = (async () =>
					createImageBitmap(
						new Blob([
							(await window.brigadir.readSmokeFrame(
								{ projectId, id: taskId },
								id,
								index
							)) as Uint8Array<ArrayBuffer>,
						])
					))();
				picture.catch(() => map.delete(index));
			}
			map.set(index, picture);
			// Dropped, not closed: another view may still draw it.
			while (map.size > cached) map.delete(map.keys().next().value!);
			return picture;
		},
		[projectId, taskId, id]
	);
	return {
		video,
		at,
		playing,
		frame,
		seek: (next) => move(Math.max(0, Math.min(durationMs, next))),
		toggle: () => {
			if (!playing && clockAt.current >= durationMs) move(0);
			setPlaying(!playing);
		},
	};
}
const token = (name: string) =>
	getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function Picture({ playback, locale }: { playback: Playback; locale: Locale }) {
	const canvas = useRef<HTMLCanvasElement>(null),
		[lost, setLost] = useState(false),
		{ video, at, frame } = playback,
		index = frameAt(video.frames, at);
	useEffect(() => {
		let live = true;
		frame(index).then(
			(image) => {
				const context = canvas.current?.getContext('2d');
				if (!live || !context) return;
				setLost(false);
				drawFrame(context, image, video.taps, at, { ring: token('--accent') });
			},
			() => live && setLost(true)
		);
		if (index + 1 < video.frames.length) void frame(index + 1).catch(() => {});
		return () => {
			live = false;
		};
	}, [frame, index, at, video]);
	return (
		<>
			<canvas ref={canvas} width={video.width} height={video.height} hidden={lost} />
			{lost && <p role="status">{t(locale, 'The video could not be read.')}</p>}
		</>
	);
}
/** The picture with the step's name, the controls and the timeline; the card and the full-size window show the same playback. */
function Player({
	playback,
	event,
	locale,
	full,
}: {
	playback: Playback;
	event: Report;
	locale: Locale;
	/** Opens the full-size window; absent in it. */
	full?: () => void;
}) {
	const { video, at, playing } = playback,
		times = stepTimes(event.steps, video.durationMs),
		current = stepAt(times, at),
		[saving, setSaving] = useState(false),
		share = (ms: number) => `${video.durationMs ? (ms / video.durationMs) * 100 : 0}%`;
	const save = async () => {
		setSaving(true);
		try {
			const url = URL.createObjectURL(
					await encodeSmokeVideo(video, playback.frame, {
						ring: token('--accent'),
						stage: token('--video-stage'),
					})
				),
				link = document.createElement('a');
			link.href = url;
			link.download = `smoke-${event.id.slice(0, 8)}.mp4`;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch {
			toastError(t(locale, 'Could not save the video.'));
		}
		setSaving(false);
	};
	return (
		<>
			<div className={styles.stage}>
				<Picture playback={playback} locale={locale} />
				{current !== null && (
					<span className={styles.chip}>
						{t(locale, 'Step {n} · {step}')
							.replace('{n}', String(current + 1))
							.replace('{step}', () => event.steps[current]!.step)}
					</span>
				)}
			</div>
			<div className={styles.controls} data-size="s">
				<IconButton
					label={t(locale, playing ? 'Pause the video' : 'Play the video')}
					onClick={playback.toggle}>
					<Glyph name={playing ? 'pause' : 'command-play'} size={13} />
				</IconButton>
				<span className={styles.time}>
					{clock(at)} / {clock(video.durationMs)}
				</span>
				<span className={styles.timeline} style={{ '--at': share(at) } as CSSProperties}>
					<span className={styles.track} />
					{times.map(
						(time, index) =>
							time !== null && (
								<span
									key={index}
									className={styles.dot}
									data-tone={stepTone[event.steps[index]!.result]}
									style={{ left: share(time) }}
								/>
							)
					)}
					<input
						type="range"
						min={0}
						max={video.durationMs}
						step={100}
						value={at}
						aria-label={t(locale, 'Time in the video')}
						aria-valuetext={clock(at)}
						onChange={(change) => playback.seek(Number(change.target.value))}
						onKeyDown={(key) => {
							// A tenth of a second a press is no way through a run: the arrows go by a second.
							const by = { ArrowLeft: -1000, ArrowDown: -1000, ArrowRight: 1000, ArrowUp: 1000 }[
								key.key
							];
							if (!by) return;
							key.preventDefault();
							playback.seek(at + by);
						}}
					/>
				</span>
				<IconButton
					label={t(locale, 'Save the video')}
					disabled={saving}
					aria-busy={saving}
					onClick={() => void save()}>
					<Glyph name={saving ? 'agent-spinner' : 'save'} size={14} />
				</IconButton>
				{full && (
					<IconButton label={t(locale, 'Show in full size')} onClick={full}>
						<Glyph name="fullscreen" size={14} />
					</IconButton>
				)}
			</div>
		</>
	);
}
/** spec/smoke-run#video: the report with the run's video — the picture, the timeline with the steps on it, and the steps, each a way to its moment. */
export function SmokeVideoCard({
	task,
	event,
	video,
	duration,
	stopped,
	locale,
}: {
	task: AgentTask;
	event: Report;
	video: SmokeVideo;
	/** The run's time as the row without a video says it. */
	duration: string;
	stopped?: string | undefined;
	locale: Locale;
}) {
	const playback = usePlayback(task, event.id, video, openingTime(event.steps, video.durationMs)),
		[full, setFull] = useState(false),
		counts = smokeCounts(event.steps),
		times = useMemo(() => stepTimes(event.steps, video.durationMs), [event, video]),
		current = stepAt(times, playback.at),
		result = event.stopped ? 'unchecked' : counts.failed ? 'failed' : 'passed';
	return (
		<ChatCard
			glyph="check-pass"
			data-smoke-row="video"
			flush
			inline
			icon={
				<span className={styles.glyph} data-tone={stepTone[result]}>
					<Glyph name={event.stopped ? 'stop' : stepGlyph[result]} size={14} />
				</span>
			}
			title={t(locale, 'smoke')}
			hint={duration}
			aside={
				<>
					{stopped && (
						<span className={event.stopped === 'limit' ? styles.amber : undefined}>{stopped}</span>
					)}
					<span>
						{t(locale, '{checked} of {all} steps')
							.replace('{checked}', String(counts.checked))
							.replace('{all}', String(counts.all))}
					</span>
					{counts.failed ? (
						<span className={styles.amber}>
							{t(locale, '{n} failed').replace('{n}', String(counts.failed))}
						</span>
					) : (
						!event.stopped && <span className={styles.green}>{t(locale, 'done')}</span>
					)}
				</>
			}>
			<Player playback={playback} event={event} locale={locale} full={() => setFull(true)} />
			<ol className={styles.steps} aria-label={t(locale, 'Smoke run steps')}>
				{event.steps.map((step, index) => {
					const time = times[index]!;
					return (
						<li key={index}>
							<button
								type="button"
								disabled={time === null}
								aria-current={index === current ? 'step' : undefined}
								data-result={step.result}
								onClick={() => time !== null && playback.seek(time)}>
								<span className={styles.time}>{time === null ? '' : clock(time)}</span>
								<span className={styles.glyph} data-tone={stepTone[step.result]}>
									<Glyph name={stepGlyph[step.result]} size={12} />
								</span>
								<span className={styles.step}>{step.step}</span>
								<small>
									{step.missing
										? t(locale, 'not in the report')
										: (step.note ??
											(step.result === 'unchecked' ? t(locale, 'unchecked (step)') : ''))}
								</small>
							</button>
						</li>
					);
				})}
			</ol>
			{full && (
				<ModalDialog
					large
					title={t(locale, 'Smoke run video')}
					locale={locale}
					close={() => setFull(false)}>
					<div className={styles.full}>
						<Player playback={playback} event={event} locale={locale} />
					</div>
				</ModalDialog>
			)}
		</ChatCard>
	);
}
