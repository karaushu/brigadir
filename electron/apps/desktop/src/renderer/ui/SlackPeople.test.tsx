import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SlackPeople } from './SlackPeople';

function render(owner: string | null) {
	return renderToStaticMarkup(
		<SlackPeople
			Row={({ label, children }) => (
				<section>
					{label}
					{children}
				</section>
			)}
			locale="en"
			busy={false}
			owner={owner}
			people={owner ? [owner, 'UOTHER'] : ['UOTHER']}
			add={() => {}}
			remove={() => {}}
		/>
	);
}

it('uses the supplied row for the owner, other members and the add field', () => {
	const html = render('UOWNER');
	expect(html.match(/<section>/g)).toHaveLength(3);
	expect(html).toContain('<section>You · OwnerUOWNER</section>');
	expect(html).toContain('data-slack-person="UOTHER"');
	expect(html).not.toContain('data-slack-person="UOWNER"');
	expect(html).toContain('data-slack-add-person');
});

it('leaves the owner row empty before verification, with no remove control or dash', () => {
	expect(render(null)).toContain('<section>You · Owner</section>');
});
