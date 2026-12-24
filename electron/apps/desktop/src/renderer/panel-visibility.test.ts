import { describe, expect, it } from 'vitest';
import { opensEditor, opensStatus, panelShortcut } from './panel-visibility';
describe('the panel and the work area (spec/task-window-workspace#layout-switch)', () => {
	it('⇧⌘E / ⇧⌘D / ⇧⌘P open the panel on their tab; the same key again hides it', () => {
		expect(panelShortcut({ panel: 'files', shown: false }, 'changes')).toEqual({
			panel: 'changes',
			panelShown: true,
		});
		expect(panelShortcut({ panel: 'files', shown: true }, 'changes')).toEqual({
			panel: 'changes',
			panelShown: true,
		});
		expect(panelShortcut({ panel: 'changes', shown: true }, 'changes')).toEqual({
			panel: 'changes',
			panelShown: false,
		});
	});
	it('Status opens once, not over a pull request and not for a person who hid it', () => {
		const opens = (
			panel: 'status' | 'changes' | 'prs',
			panelShown: boolean,
			statusOpened = false
		) => opensStatus({ panel, panelShown, statusOpened });
		expect(opens('changes', false)).toBe(true);
		expect(opens('changes', true)).toBe(true);
		expect(opens('changes', true, true)).toBe(false);
		expect(opens('prs', true)).toBe(false);
		expect(opens('status', false)).toBe(false);
	});
	it('a document put on screen shows the work area; the switch itself decides its own patch', () => {
		expect(opensEditor({ surface: 'diff' }, 0)).toBe(true);
		expect(opensEditor({ activeDocument: 'file:a' }, 1)).toBe(true);
		expect(opensEditor({ documents: [1, 2] }, 1)).toBe(true);
		expect(opensEditor({ documents: [1] }, 1)).toBe(false);
		expect(opensEditor({ surface: 'chat' }, 1)).toBe(false);
		expect(opensEditor({ surface: 'diff', workShown: false }, 0)).toBe(false);
	});
});
