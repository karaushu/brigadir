import { t, type AttachmentHolder, type Locale, type PromptAttachment } from '@brigadir/core';
import { toastError } from './ui/Toast';

type Page = () => void;
/** spec/composer#window-snapshot: the New task page on screen takes the snapshot, not the task behind it. */
let page: Page | null = null,
	waiting = false;
/** The New task page names itself while it is open; a snapshot that opened the page is added at once. */
export function snapshotPage(take: Page) {
	page = take;
	if (waiting) {
		waiting = false;
		take();
	}
	return () => {
		if (page === take) page = null;
	};
}
/** False when no New task page is open. */
export function snapshotToPage() {
	page?.();
	return page !== null;
}
export function snapshotToNextPage() {
	waiting = true;
}
/** Takes the snapshot into the holder; says why when there is none. */
export async function windowSnapshot(
	locale: Locale,
	holder: AttachmentHolder
): Promise<PromptAttachment | null> {
	const result = await window.brigadir.attachWindowSnapshot(holder).catch(() => null);
	if (result?.kind === 'attached') return result.attachment;
	if (result?.kind === 'denied')
		toastError(t(locale, 'No permission to record the screen.'), {
			action: {
				label: t(locale, 'Open System Settings'),
				run: () => void window.brigadir.openWindowSnapshotAccess().catch(() => {}),
			},
		});
	else if (result?.kind !== 'off')
		toastError(
			t(
				locale,
				result ? 'No window of another app on screen.' : 'Could not take the window snapshot.'
			)
		);
	return null;
}
