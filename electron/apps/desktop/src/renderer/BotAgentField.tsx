import {
	agentProviders,
	helperEfforts,
	modelDisplayName,
	selectOption,
	t,
	type AgentProviderId,
	type HelperRun,
	type Locale,
} from '@brigadir/core';
import { ComposerOptions, type CapsuleModels } from './ComposerOptions';
import { useHelperSettings, useProviderCatalogs } from './HelperAgent';

const providerName: Record<AgentProviderId, string> = { claude: 'Claude', codex: 'Codex' };
/**
 * spec/bots#agent: the bot's agent — `Same as Default agent` or a provider · model · effort — in the model · effort capsule of
 * Customize per action (rule 17). Saves at once.
 */
export function BotAgentField({
	locale,
	value,
	disabled = false,
	filled = false,
	inherits = true,
	onChange,
}: {
	locale: Locale;
	value: HelperRun | null;
	disabled?: boolean;
	filled?: boolean;
	/** Offers `Same as Default agent`; without it the agent is always named. */ inherits?: boolean;
	onChange(next: HelperRun | null): void;
}) {
	const helper = useHelperSettings(),
		enabled = helper?.enabled ?? null,
		catalogs = useProviderCatalogs(enabled);
	const sameAs = t(locale, 'Same as Default agent'),
		defaultProvider = helper?.defaultProvider ?? 'claude';
	const catalog = value ? catalogs[value.provider] : undefined,
		modelOption = catalog ? selectOption(catalog.options, 'model') : undefined,
		modelName =
			value &&
			(modelDisplayName(
				modelOption?.choices.find((choice) => choice.value === value.model)?.name ?? value.model,
				value.provider
			) ||
				providerName[value.provider]);
	const efforts = value ? helperEfforts(catalog, value.model) : [],
		ownLevel = value
			? selectOption(catalog?.byModel?.[value.model] ?? catalog?.options ?? [], 'effort')?.value
			: undefined,
		effort =
			efforts.find((item) => item.value === value?.effort) ??
			efforts.find((item) => item.value === ownLevel) ??
			efforts[0];
	const models: CapsuleModels = {
		groups: agentProviders
			.filter((provider) => enabled?.[provider])
			.map((provider) => {
				const own = catalogs[provider],
					model = own ? selectOption(own.options, 'model') : undefined;
				return {
					provider,
					name: providerName[provider],
					choices:
						own === undefined
							? null
							: (model?.choices ?? [])
									.filter((choice) => choice.value !== 'default')
									.map((choice) => ({
										value: choice.value,
										name: choice.name,
										description: choice.description,
									})),
					task: null,
					limit: null,
				};
			}),
		provider: value?.provider ?? defaultProvider,
		value: value?.model ?? '',
		label: modelName ?? sameAs,
		note: '',
		title: t(locale, 'Agent'),
		side: 'bottom',
		narrow: false,
		inherit: inherits
			? {
					label: sameAs,
					detail: providerName[defaultProvider],
					active: !value,
					onChoose: () => onChange(null),
				}
			: undefined,
		onChoose: (provider: AgentProviderId, model: string) => {
			const levels = helperEfforts(catalogs[provider], model);
			onChange({
				provider,
				model,
				effort: levels.some((item) => item.value === value?.effort)
					? (value?.effort ?? null)
					: null,
			});
		},
		...(value && efforts.length
			? {
					effort: {
						choices: efforts,
						value: effort?.value ?? efforts[0]!.value,
						onChoose: (next: string) => onChange({ ...value, effort: next }),
					},
				}
			: {}),
	};
	return (
		<ComposerOptions
			raised
			filled={filled}
			provider={models.provider}
			locale={locale}
			disabled={disabled}
			locked={false}
			models={models}
		/>
	);
}
