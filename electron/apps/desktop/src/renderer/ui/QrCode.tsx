import { useMemo } from 'react';
import { qrMatrix } from '@brigadir/core';
import s from './QrCode.module.css';

/** Quiet zone, in modules, that a scanner needs around the code. */
const quiet = 4;
/**
 * spec/remote-access-and-mobile#phone-pairing-qr: a QR code of `text` — dark modules on a light plate in every theme (`--qr-ink` on `--qr-paper`), with its
 * quiet zone. Nothing is drawn when the text does not fit.
 */
export function QrCode({ text, size, label }: { text: string; size: number; label: string }) {
	const path = useMemo(() => {
		const modules = qrMatrix(text);
		if (!modules) return null;
		let d = '';
		modules.forEach((row, y) =>
			row.forEach((dark, x) => {
				if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
			})
		);
		return { d, side: modules.length + quiet * 2 };
	}, [text]);
	if (!path) return null;
	return (
		<svg
			className={s.qr}
			role="img"
			aria-label={label}
			width={size}
			height={size}
			viewBox={`0 0 ${path.side} ${path.side}`}
			shapeRendering="crispEdges"
			data-qr={text}>
			<rect width={path.side} height={path.side} className={s.paper} />
			<path d={path.d} className={s.ink} />
		</svg>
	);
}
