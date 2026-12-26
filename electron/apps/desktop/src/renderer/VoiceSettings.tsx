import { useEffect, useRef, useState } from 'react';
import { t, type AppSettings, type Locale, type VoiceOptions } from '@brigadir/core';
import { IconButton, Popup } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { VoiceBars, voiceProblemText } from './ui/VoiceStrip';
import { SettingsRow, SettingsSection } from './SettingsForm';
import { useSystemShortcutRow } from './SystemShortcutRow';
import { subscribeVoiceLevel, useVoiceSample, useVoiceState } from './voice-data';
import s from './VoiceSettings.module.css';

/**
 * spec/voice#voice-module: the Voice module's popup — the provider's voices (its default first) with a sample of each, the microphone, and
 * the system-wide key of `Talk to Brigadir` with the keymap's key field; amber `Taken by another app` when the system refuses the registration.
 */
export function VoiceSettings({
	locale,
	settings,
	busy,
	update,
}: {
	locale: Locale;
	settings: AppSettings;
	busy: boolean;
	update(patch: Partial<AppSettings>): void;
}) {
	const [options, setOptions] = useState<VoiceOptions | null>(null);
	useEffect(() => {
		let live = true;
		void window.brigadir
			.readVoiceOptions()
			.then((value) => live && setOptions(value))
			.catch(() => {});
		return () => {
			live = false;
		};
	}, [settings.keymap]);
	const shortcut = useSystemShortcutRow({
		command: 'voice',
		taken: options?.shortcutTaken === true,
		locale,
		settings,
		busy,
		update,
	});
	const voice = settings.voice,
		voiceLabel = t(locale, 'Voice'),
		microphoneLabel = t(locale, 'Microphone');
	const voices = options?.voices ?? [];
	const microphones = options?.microphones ?? [];
	// spec/voice#voice-sample: a sample plays while no voice session is live; it stops when the popup closes.
	const sample = useVoiceSample(),
		session = useVoiceState(),
		playing = sample.kind === 'playing',
		sampleOff = busy || voices.length === 0 || session.kind === 'live',
		chosen = voice.voice ?? voices[0] ?? null,
		playingRef = useRef(playing);
	playingRef.current = playing;
	useEffect(
		() => () => {
			if (playingRef.current) void window.brigadir.voiceSample('stop', null).catch(() => {});
		},
		[]
	);
	const play = (name: string | null) =>
		void window.brigadir.voiceSample('play', name).catch(() => {});
	const sampleLabel = playing ? t(locale, 'Stop the sample') : t(locale, 'Play a sample');
	return (
		<SettingsSection label={voiceLabel} disabled={busy}>
			<SettingsRow
				label={voiceLabel}
				hint={
					playing
						? t(locale, 'Playing a sample')
						: sample.kind === 'problem'
							? voiceProblemText(locale, sample)
							: undefined
				}
				warning={sample.kind === 'problem'}>
				<span className={s.voice}>
					<IconButton
						label={sampleLabel}
						held={playing}
						aria-pressed={playing}
						disabled={sampleOff && !playing}
						data-voice-sample={sample.kind}
						onClick={() =>
							playing
								? void window.brigadir.voiceSample('stop', null).catch(() => {})
								: play(chosen)
						}>
						{playing ? (
							<VoiceBars size="sample" tone="fg" source="output" subscribe={subscribeVoiceLevel} />
						) : (
							<Glyph name="speaker" size={14} />
						)}
					</IconButton>
					<Popup
						label={voiceLabel}
						value={voice.voice ?? voices[0] ?? ''}
						disabled={busy || voices.length === 0}
						options={voices
							.concat(voice.voice && !voices.includes(voice.voice) ? [voice.voice] : [])
							.map((name) => ({ value: name, label: name }))}
						// The provider's first voice is its default: choosing it stores null, so a new default follows. Choosing plays its sample.
						onChange={(value) => {
							update({ voice: { ...voice, voice: value === voices[0] ? null : value } });
							if (session.kind !== 'live') play(value);
						}}
					/>
				</span>
			</SettingsRow>
			{shortcut}
			<SettingsRow label={microphoneLabel}>
				<Popup
					label={microphoneLabel}
					value={voice.microphone ?? ''}
					disabled={busy}
					options={[
						{ value: '', label: t(locale, 'System default') },
						...microphones.map((device) => ({
							value: device.id,
							label: device.label || device.id,
						})),
						...(voice.microphone && !microphones.some((device) => device.id === voice.microphone)
							? [{ value: voice.microphone, label: voice.microphone }]
							: []),
					]}
					onChange={(value) => update({ voice: { ...voice, microphone: value || null } })}
				/>
			</SettingsRow>
		</SettingsSection>
	);
}
