import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LimitCard } from './LimitCard';

it('names the agent and carries the switch in both languages (spec/agents-and-providers#limit-resume)', () => {
	const card = (locale: 'en' | 'uk', on: boolean) =>
		renderToStaticMarkup(
			<LimitCard
				provider="claude"
				resetsAt={null}
				locale={locale}
				on={on}
				disabled={false}
				onChange={() => {}}
			/>
		);
	expect(card('uk', true)).toContain('Ліміт Claude вичерпано');
	expect(card('uk', true)).toContain('Продовжити після скидання');
	expect(card('en', true)).toMatch(/role="switch"[^>]*aria-checked="true"/);
	expect(card('en', false)).toMatch(/role="switch"[^>]*aria-checked="false"/);
});
