import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
	Sheet,
	SheetBody,
	SheetColumns,
	SheetFooter,
	SheetGroup,
	SheetLabel,
	SheetMain,
	SheetRail,
} from './Sheet';

it('keeps the name and Esc above the main column and rail, with actions below both', () => {
	const close = () => {};
	const html = renderToStaticMarkup(
		<Sheet aria-label="New bot" close={close}>
			<form>
				<SheetBody
					locale="en"
					disabled={false}
					close={close}
					nameField={{ 'aria-label': 'Bot name', defaultValue: 'Scout' }}>
					<SheetColumns>
						<SheetMain>Instructions</SheetMain>
						<SheetRail label="Bot options">
							<SheetGroup>
								<SheetLabel>Projects</SheetLabel>
							</SheetGroup>
						</SheetRail>
					</SheetColumns>
				</SheetBody>
				<SheetFooter>
					<button type="submit">Create bot</button>
				</SheetFooter>
			</form>
		</Sheet>
	);
	expect(html).toMatch(
		/<header[^>]*data-size="l".*aria-label="Bot name".*aria-keyshortcuts="Escape".*>Esc<.*<\/header>/
	);
	expect(html).toMatch(
		/Instructions.*<aside[^>]*aria-label="Bot options".*Projects.*<\/aside>.*<footer[^>]*data-size="m".*Create bot/
	);
});

it('supports a fixed task heading, project and error inside the disabled form body', () => {
	const html = renderToStaticMarkup(
		<SheetBody
			locale="en"
			disabled
			title="New task"
			titleId="new-task-title"
			project="choice"
			close={() => {}}
			error="Request failed">
			<SheetColumns>
				<SheetMain>Prompt</SheetMain>
			</SheetColumns>
		</SheetBody>
	);
	expect(html).toMatch(
		/<fieldset[^>]*disabled.*<h1 id="new-task-title".*New task.*choice.*>Esc<.*Prompt.*role="alert">Request failed/
	);
	expect(html).not.toContain('<input');
});
