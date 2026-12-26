# Design tokens

Reference of the CSS custom properties that style Brigadir's renderer. The source of truth is
`electron/apps/desktop/src/renderer/tokens.css`; the phone client adds touch overrides in
`electron/apps/desktop/src/renderer-mobile/mobile.css`, and a few values are set at run time by
`renderer/apply-appearance.ts`. This file lists names and values; the rules for using them are in
[Appearance](spec/appearance.md#design-tokens).

Code uses token **names**, never their values. Feature CSS does not hardcode a colour or shadow, and a control takes
its size from the [control scale](#control-scale), never from a local `height`, `padding` or `font-size`.

## How tokens switch

| Attribute or condition | Set by | Effect |
| --- | --- | --- |
| `:root` | — | light values, the default |
| `:root[data-theme='dark']` | `useApplyAppearance` from `settings.appearance` | dark values |
| `[data-palette='light' \| 'dark']` | the Kit (`View ▸ Kit`) | one theme inside a subtree, so both themes show side by side |
| `:root[data-accent='…']` | `useApplyAppearance` from `settings.accent` | accent values ([Accent](#accent)) |
| `:root[data-accent-text='dark']` | `useApplyAppearance` for the `system` accent | dark `--selfg` on a light OS accent |
| `:root[data-code-theme='brigadir' \| 'vscode' \| 'intellij']` | `useApplyAppearance` from `editor.codeTheme` | syntax colours ([Syntax](#syntax)) |
| `:root[data-syntax-styles='off']` | `useApplyAppearance` | no bold keywords or italic comments |
| `:root[data-platform='win32' \| 'linux']` | main | OS caption-button overlay tokens |
| `:root[data-touch]` | the phone client | touch sizes ([Phone](#phone)) |
| `[data-size='s' \| 'm' \| 'l' \| 'xl']` | a control or a row | the working control set `--c-*` |
| `[data-appearance='…']` | a control | the appearance set `--ap-*` |
| `@media (prefers-contrast: more)` | the OS | stronger filled warning and danger, darker or lighter comments, stronger `--line` / `--line2`, an opaque `--pop`, a stronger `--toast-rim` |
| `@media (prefers-reduced-motion: reduce)` | the OS | movement off, fades kept, spinners slower ([motion.md](motion.md)) |

## Surfaces and text

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--win` | `#ffffff` | `#1e1e1e` | window background |
| `--content` | `#ffffff` | `#1e1e1e` | content area |
| `--tb` | `#ffffff` | `#1e1e1e` | the toolbar tone, the window's own (the top strip itself uses `--strip-bg`) |
| `--sb` | `#f2f2f5` | `#262628` | sidebar, opaque |
| `--sb-glass` | `rgba(242,242,245,.96)` | `rgba(38,38,40,.96)` | sidebar glass |
| `--card` | `#ffffff` | `#2a2a2c` | cards, dialogs; popovers under «Reduce transparency» |
| `--pop` | `rgba(255,255,255,.94)` | `rgba(48,48,50,.94)` | glass of popovers, menus, toasts, confirmations (HC: `#ffffff` / `#303032`) |
| `--toast-wash` / `--toast-rim` | `12%` / `32%` | `18%` / `40%` | share of a toast kind's colour in its glass and inner rim (HC rim: `70%`) |
| `--glass` / `--glass-solid` | `rgba(240,240,243,.76)` / `#efeff2` | `rgba(50,50,54,.66)` / `#2b2b2e` | glass strips and the deck |
| `--float-bar` / `--float-bar-solid` | `rgba(234,234,238,.94)` / `#eaeaee` | `rgba(58,58,62,.94)` / `#3a3a3e` | the bar over selected code and its reason chip, a step off the code surface (HC: `#e4e4e8` / `#404044`) |
| `--glass-edge` | `rgba(255,255,255,.95)` | `rgba(255,255,255,.1)` | the top edge of a glass surface |
| `--glass-c` / `--glass-c-solid` | `rgba(255,255,255,.8)` / `#ffffff` | `rgba(46,46,48,.82)` / `#2c2c2e` | the composer island and the find bar |
| `--cap` | `var(--tint)` | `var(--tint)` | toolbar capsule |
| `--win-a` | `rgba(255,255,255,.84)` | `rgba(30,30,30,.84)` | the window colour under a fade |
| `--bubble` | `rgba(0,0,0,.09)` | `rgba(255,255,255,.12)` | the person's message bubble |
| `--hunk` | `rgba(0,0,0,.03)` | `rgba(255,255,255,.035)` | a diff block's ground |
| `--line-current` | `rgba(0,0,0,.035)` | `rgba(255,255,255,.04)` | the code editor's caret row (high contrast .07 / .08) |
| `--field` | `#ffffff` | `#1e1e1e` | a focused or open field |
| `--strip-bg` | `var(--win)` | `var(--win)` | the window's top strip; the OS caption buttons follow it |
| `--sep` | `#dcdcde` | `#3a3a3c` | separators, default borders |
| `--hair` | `rgba(0,0,0,.09)` | `rgba(255,255,255,.08)` | hairline inside a surface |
| `--hairline` | `0.5px` (1× screen: `1px`) | same | thickness of a separator drawn as its own element |
| `--line` | `rgba(0,0,0,.12)` | `rgba(255,255,255,.12)` | half-pixel edge, menu separator (HC `.28`) |
| `--line2` | `rgba(0,0,0,.34)` | `rgba(255,255,255,.3)` | radio and checkbox ring, neutral outline (HC `.5` / `.55`) |
| `--fg` | `rgba(0,0,0,.86)` | `rgba(255,255,255,.9)` | primary text |
| `--fg2` | `rgba(0,0,0,.63)` | `rgba(255,255,255,.64)` | secondary text |
| `--fg3` | `rgba(0,0,0,.58)` | `rgba(255,255,255,.55)` | tertiary text, placeholders |
| `--tint` | `rgba(0,0,0,.05)` | `rgba(255,255,255,.07)` | soft fill, field background |
| `--tint2` | `rgba(0,0,0,.09)` | `rgba(255,255,255,.12)` | pressed fill, counters, switch track |
| `--hover` | `rgba(0,0,0,.045)` | `rgba(255,255,255,.055)` | neutral row hover |
| `--tray` | `--win` at 70 % | `rgba(0,0,0,.22)` | lighter tray inside a card |
| `--code` | `rgba(0,0,0,.04)` | `rgba(255,255,255,.05)` | code block surface |
| `--term` | `#ffffff` | `#1e1e1e` | terminal surface — the window's own tone |
| `--knob` | `#ffffff` | `#ffffff` | switch knob on any fill |
| `--knob-shadow` | `0 1px 2px rgba(0,0,0,.25)` | the same | the knob's lift |
| `--modal-scrim` | `rgba(0,0,0,.3)` | `rgba(0,0,0,.46)` | modal backdrop |
| `--qr-ink` / `--qr-paper` | `#000000` / `#ffffff` | `#000000` / `#ffffff` | the pairing QR: dark on light in every theme |
| `--spot-scrim` | `rgba(0,0,0,.2)` | `rgba(0,0,0,.5)` | the intro spotlight's dimming (High Contrast `.36` / `.66`) |
| `--crew-node` | `--card` | `--tint` | a node of the intro's crew tree |

`:root` also sets `color-scheme` to `light` or `dark`, `font-family: var(--ui-family)`, `font-size: var(--text-13)`,
`color: var(--fg)` and `background: var(--win)`.

## Status colours

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--amber` | `#985000` | `#ff9f0a` | warning, "needs you" |
| `--amber-text` | `#985000` | `#ff9f0a` | amber text and outline edge |
| `--amber-soft` | `rgba(163,82,0,.09)` | `rgba(255,159,10,.13)` | soft warning fill |
| `--amber-hover` / `--amber-press` | `rgba(163,82,0,.17)` / `.25` | `rgba(255,159,10,.22)` / `.3` | hover and press on amber |
| `--red` | `#c4001a` | `#ff6961` | danger, destructive actions |
| `--red-soft` | `rgba(215,0,21,.09)` | `rgba(255,69,58,.14)` | soft danger fill |
| `--green` | `#1a7f37` | `#32d74b` | success, added, approve |
| `--green-soft` | `rgba(26,127,55,.11)` | `rgba(50,215,75,.14)` | soft success fill |
| `--purple` | `#7a3fc0` | `#d08cf7` | merged state |
| `--purple-soft` | `rgba(130,80,223,.13)` | `rgba(208,140,247,.2)` | soft purple fill |
| `--teal` | `#0b6e75` | `#67d4c0` | a kind's tile ([status tile](spec/appearance.md#status-tile)) |
| `--teal-soft` | `rgba(11,110,117,.12)` | `rgba(103,212,192,.18)` | soft teal fill |

Filled warning and danger keep at least 4.5 : 1 with their text, also with high contrast on:

| Token | Light | Dark | High contrast light | High contrast dark |
| --- | --- | --- | --- | --- |
| `--amber-fill` | `#985000` | `#ff9f0a` | `#8a4600` | `#ffb340` |
| `--on-amber` | `#ffffff` | `rgba(0,0,0,.85)` | `#ffffff` | `rgba(0,0,0,.85)` |
| `--red-fill` | `#c4001a` | `#c9302a` | `#b3000f` | `#b52a22` |
| `--on-red` | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` |

## Accent

The accent comes from `settings.accent` ([Accent](spec/appearance.md#accent)). Named accents are set in
`tokens.css`; only `system` reads the OS colour, set inline as `--accent-os`.

| Token | Value | Use |
| --- | --- | --- |
| `--accent` | per accent | text, lines, borders and small marks on a surface |
| `--accent-fill` | `var(--accent)` unless the accent sets it | fills under `--selfg`: primary button, switch on, checked box, active menu item |
| `--selfg` | per accent | text and marks on `--accent-fill` |
| `--accent-opacity` | `14%` light, `20%` dark (yellow `18%` light) | strength of `--accent-soft` |
| `--accent-soft` | `--accent-fill` mixed at `--accent-opacity` | soft selected and pressed fill |
| `--sel-opacity` | `13%` light, `22%` dark | strength of `--sel` |
| `--sel` | `--accent` mixed at `--sel-opacity` | a selected row or card in a list, under `--fg` |
| `--accent-text` | `--accent` | small accent text on `--card` |
| `--ring-soft` | `0 0 0 2px` `--accent` at 55 % | keyboard focus of a pill or a whole row |
| `--ring-soft-in` | `inset 0 0 0 2px` `--accent` at 55 % | the same ring inside a full-width panel row |

| `data-accent` | Light `--accent` | Light `--accent-fill` | Dark `--accent` / fill | `--selfg` |
| --- | --- | --- | --- | --- |
| `system` | `--accent-os` 78 % with black, default OS colour `#007aff` | `--accent-os` 86 % with black | `--accent-os` 74 % with white / the light fill | `#ffffff`; with `data-accent-text='dark'` `rgba(0,0,0,.85)`, the fill `--accent-os` itself and light text at 52 % |
| `blue` | `#0058c9` | `#0064e1` | `#4da3ff` / `#0a6fe0` | `#ffffff` |
| `indigo` | `#5351cf` | `#5856d6` | `#9795ff` / `#6966d6` | `#ffffff` |
| `purple` | `#913bbc` | `#9a3fc8` | `#ce82f5` / `#a44dd0` | `#ffffff` |
| `pink` | `#b72f6b` | `#c93375` | `#f276ac` / `#c8427c` | `#ffffff` |
| `teal` | `#097084` | `#0a7d93` | `#40c8e0` | `#ffffff` light, `rgba(0,0,0,.85)` dark |
| `yellow` | `#826000` | `#f5bd00` | `#f8c500` | `rgba(0,0,0,.85)` |
| `graphite` | `#636368` | `#6e6e73` | `#a4a4a8` / `#747478` | `#ffffff` |

`--swatch-blue`, `--swatch-indigo`, `--swatch-purple`, `--swatch-pink`, `--swatch-teal`, `--swatch-yellow` and
`--swatch-graphite` hold each accent's fill in the current theme for the accent picker.

## Controls

### Control scale

One size sets every dimension of a control ([Control size scale](spec/appearance.md#control-scale)).

| Size | `--control-h-*` | `--control-px-*` | `--control-r-*` | `--control-fs-*` | `--control-icon-*` | `--control-gap-*` | `--control-box-*` | `--control-sw-w-*` × `--control-sw-h-*` | `--control-seg-r-*` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `s` | 24px | 10px | 7px | `--text-12` | 14px | 6px | 14px | 30 × 18px | 6px |
| `m` | 28px | 14px | 8px | `--text-13` | 16px | 6px | 16px | 34 × 20px | 7px |
| `l` | 32px | 16px | 9px | `--text-13` | 16px | 6px | 18px | 40 × 24px | 7px |
| `xl` | 40px | 18px | 10px | `--text-14` | 18px | 8px | 20px | 48 × 28px | 8px |

- `data-size` publishes the working set `--c-h`, `--c-px`, `--c-r`, `--c-fs`, `--c-ic`, `--c-gap`, `--c-box`,
  `--c-sw-w`, `--c-sw-h`, `--c-seg-r`, `--c-ghost-r` (a ghost icon button's radius: `--control-ghost-r-s` 50 % at S, the size
  radius above). Without `data-size` the set is `m`.
- `--control-disabled: 0.4` is the opacity of a disabled control.
- `--control-min-target: 24px` is the smallest clickable target.
- `--strip-h: 48px` is the height of the window's top strip (sidebar header, task toolbar, project header, caption
  buttons).

### Appearance

`data-appearance` publishes `--ap` (fill), `--ap-fg` (text on the fill), `--ap-text` (text without a fill),
`--ap-soft` (soft fill) and `--ap-line` (outline text and edge).

| `data-appearance` | `--ap` | `--ap-fg` | `--ap-text` | `--ap-soft` | `--ap-line` |
| --- | --- | --- | --- | --- | --- |
| `primary` | `--accent-fill` | `--selfg` | `--accent` | `--accent-soft` | `--accent` |
| `neutral` | `--fg` | `--win` | `--fg` | `--tint` | `--fg2` |
| `warning` | `--amber-fill` | `--on-amber` | `--amber` | `--amber-soft` | `--amber-text` |
| `danger` | `--red-fill` | `--on-red` | `--red` | `--red-soft` | `--red` |

### States and segments

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--segment-hover` | `rgba(0,0,0,.045)` | `rgba(255,255,255,.055)` | hover layer on any button or field |
| `--segment-press` | `rgba(0,0,0,.09)` | `rgba(255,255,255,.12)` | pressed layer |
| `--solid-hover` | `rgba(255,255,255,.12)` | the same | hover layer on a solid fill |
| `--segment-on` | `#ffffff` | `rgba(255,255,255,.17)` | the chosen segment, a raised `Popup` |
| `--segment-on-shadow` | `0 0 0 .5px rgba(0,0,0,.08), 0 1px 2px rgba(0,0,0,.12)` | `none` | their lift |

The global `button:hover` and `button:active` rules draw these as a `background-image` layer over the button's own
fill ([Hover](spec/appearance.md#hover)). `Segments` sets `--segment-x`, `--segment-width` and `--segment-height`
on its group to place the sliding indicator.

## Shadows

| Token | Light | Dark |
| --- | --- | --- |
| `--shadow` | `rgba(0,0,0,.18)` | `rgba(0,0,0,.45)` |
| `--pop-shadow` | `0 0 0 .5px rgba(0,0,0,.14), 0 18px 48px -12px rgba(0,0,0,.3)` | `0 0 0 .5px rgba(255,255,255,.14), 0 18px 48px -12px rgba(0,0,0,.8)` |
| `--shadow-menu`, `--shadow-modal`, `--shadow-float` | `var(--pop-shadow)` | same |
| `--card-shadow`, `--lift` | `0 0 0 .5px rgba(0,0,0,.13), 0 6px 18px -6px rgba(0,0,0,.14)` | `0 0 0 .5px rgba(255,255,255,.1), 0 8px 22px -8px rgba(0,0,0,.7)` |
| `--card-hover-shadow` | `0 0 0 1px var(--line2), 0 8px 22px -8px rgba(0,0,0,.22)` | `0 0 0 1px var(--line2), 0 8px 22px -8px rgba(0,0,0,.6)` |
| `--board-column` | `rgba(0,0,0,.035)` (high contrast `.06`) | `rgba(255,255,255,.035)` (high contrast `.07`) |
| `--card-wait`, `--card-wait-line` | `--amber` 6 % over `--card`; `--amber` 50 % (high contrast `--amber`) | `--amber` 11 % over `--card`; `--amber` 62 % (high contrast `--amber`) |
| `--comp-shadow` | `0 0 0 .5px rgba(0,0,0,.1), 0 12px 32px -12px rgba(0,0,0,.2), 0 2px 6px -2px rgba(0,0,0,.06)` | `0 0 0 .5px rgba(255,255,255,.1), 0 14px 36px -12px rgba(0,0,0,.7)` |
| `--glass-shadow` | `0 0 0 .5px rgba(0,0,0,.09), 0 12px 32px -14px rgba(0,0,0,.18)` | `0 0 0 .5px rgba(0,0,0,.7), 0 12px 32px -14px rgba(0,0,0,.7)` |
| `--cap-shadow` | `none` | `none` |
| `--viewer-image-shadow` | `0 10px 40px -6px rgba(0,0,0,.35), 0 0 0 .5px var(--line)` | the same |
| `--viewer-arrow-shadow` | `0 0 0 .5px var(--line2), 0 4px 12px -4px rgba(0,0,0,.2)` | the same |

Every surface over the window — menus and popovers (`--shadow-menu`), modals and sheets (`--shadow-modal`), toasts and
floating panels (`--shadow-float`) — lifts with `--pop-shadow`; `--card-shadow` (`--lift`) is a card in the log or a
floating card, `--comp-shadow` the composer island, `--glass-shadow` a glass strip, `--cap-shadow` the toolbar capsule (none: it is flat);
`--viewer-image-shadow` and `--viewer-arrow-shadow` lift the picture and the round arrows of the image viewer.
`--mark-red` (`#ff3b30`), `--mark-yellow` (`#ffcc00`) and `--mark-blue` (`#0a84ff`) are the pens of the viewer's
[drawing](spec/chat.md#image-marks); they have one value in both themes, because the drawing goes to the agent.

## Typography

### Families

| Token | Value |
| --- | --- |
| `--ui-family` | `'Geist', -apple-system, 'SF Pro Text', system-ui, sans-serif`; a family chosen in Settings goes first |
| `--mono-family` | `'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace` |

Geist and Geist Mono are bundled ([Bundled Geist](spec/appearance.md#bundled-fonts),
[third-party assets](third-party-assets.md#fonts)).

### Interface text sizes

Every interface font size is a `--text-N` token: `calc(N px × --ui-scale)`. `--ui-scale` is the interface size
divided by 13 ([Interface font](spec/appearance.md#interface-font)).

| Token | Size at scale 1 |
| --- | --- |
| `--text-7` … `--text-10` | 7, 8, 9, 10 px |
| `--text-10-5` | 10.5 px |
| `--text-11` | 11 px |
| `--text-11-5` | 11.5 px |
| `--text-12` | 12 px |
| `--text-12-5` | 12.5 px |
| `--text-13` | 13 px, the body size |
| `--text-chat` | 13.5 px, the chat's body |
| `--text-14`, `--text-14-5`, `--text-15`, `--text-16`, `--text-18`, `--text-19`, `--text-20`, `--text-22`, `--text-24` | 14, 14.5, 15, 16, 18, 19, 20, 22, 24 px |

- `--chat-scale` is the chat size divided by 13.5 ([Chat text size](spec/appearance.md#chat-text-size)). Under
  `[data-chat-text]`, `--ui-scale` becomes `--chat-scale`; a popover inside it goes back to `--interface-scale`.
- The text tokens are declared again on every root that scales differently, because a custom property with `var()`
  is computed where it is declared.

### Code surfaces

`useApplyAppearance` sets these for each of `terminal`, `diff` and `editor` from `settings.typography`
([Code surfaces](spec/appearance.md#code-typography)):

| Token | Value |
| --- | --- |
| `--{surface}-family` | the chosen family, or Geist Mono |
| `--{surface}-size` | size in px (defaults: terminal 13, diff 11, editor 12) |
| `--{surface}-line` | `round(size × lineHeight)` px (defaults: terminal 13, diff 18, editor 19) |
| `--{surface}-ligatures` | `normal` or `none` |
| `--{surface}-features` | `"ss11" 1` with ligatures on, otherwise `normal` |
| `--terminal-weight` | the terminal font weight, default 400 |

## Syntax

The code theme recolours only syntax tokens of the editor and the diff. Seven token kinds are drawn by the
`.syntax-*` classes ([Syntax highlighting](spec/editor-code-intelligence.md#syntax-highlighting)).

| Token | Brigadir light | Brigadir dark | VS Code light | VS Code dark | IntelliJ light | IntelliJ dark |
| --- | --- | --- | --- | --- | --- | --- |
| `--syntaxKeyword` | `#9b2393` | `#ff7ab2` | `#0000ff` | `#569cd6` | `#0033b3` | `#cf8e6d` |
| `--syntaxString` | `#c41a16` | `#fc8d84` | `#a31515` | `#ce9178` | `#067d17` | `#6aab73` |
| `--syntaxComment` | `#5d6c79` | `#94a1ad` | `#008000` | `#6a9955` | `#8c8c8c` | `#7a7e85` |
| `--syntaxNumber` | `#1c00cf` | `#d0bf69` | `#098658` | `#b5cea8` | `#1750eb` | `#2aacb8` |
| `--syntaxType` | `#0b4f79` | `#5dd8ff` | `#267f99` | `#4ec9b0` | `#000000` | `#bcbec4` |
| `--syntaxFunction` | `#326d74` | `#67b7a4` | `#795e26` | `#dcdcaa` | `#00627a` | `#56a8f5` |
| `--syntaxProperty` | `#874411` | `#e1b38a` | `#001080` | `#9cdcfe` | `#871094` | `#c77dbb` |

- With high contrast on, `--syntaxComment` is `#555555` light and `#b0b0b0` dark in every code theme.
- Unless `data-syntax-styles='off'`, keywords are bold and comments italic, with `font-synthesis: none`
  ([Font styles](spec/editor-code-intelligence.md#font-styles)).
- `--codeSwatch-{theme}-{1…5}` (themes `brigadir`, `vscode`, `intellij`) hold five sample colours per theme and theme
  mode for the code theme picker: keyword, string, function, type, comment.

## Diff

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--diffAddedBg` | `rgba(52,199,89,.13)` | `rgba(48,209,88,.11)` | added line background |
| `--diffRemovedBg` | `rgba(255,59,48,.09)` | `rgba(255,69,58,.11)` | removed line background |
| `--diffAddedGutter` | `rgba(52,199,89,.16)` | `rgba(48,209,88,.17)` | an added line's gutter |
| `--diffRemovedGutter` | `rgba(255,59,48,.13)` | `rgba(255,69,58,.17)` | a removed line's gutter |
| `--diffAddedWord` | `rgba(52,199,89,.3)` | `rgba(48,209,88,.3)` | a changed word on an added line |
| `--diffRemovedWord` | `rgba(255,59,48,.24)` | `rgba(255,69,58,.3)` | a changed word on a removed line |
| `--diffAddedFg` | `#1a7f37` | `#32d74b` | `+` sign and `+N` counts |
| `--diffRemovedFg` | `#c4001a` | `#ff6961` | `−` sign and `−N` counts |
| `--diffGutter` | `rgba(0,0,0,.03)` | `rgba(255,255,255,.035)` | gutter background |

## Fixed palettes

These palettes never follow the accent and avoid the status red, amber and the selection blue where they mark
identity.

| Group | Tokens | Notes |
| --- | --- | --- |
| Project dots | `--project-0` … `--project-8` | light `#8e44ad #0f8f88 #7c8f1a #c2337f #2e8b45 #a68a00 #5f7a92 #8c6444 #6b6fc2`; dark `#bf5af2 #3ad4cb #c8dc46 #f26cad #4fcf7a #e6c23a #9cb0bd #c99a76 #a8abf0` |
| Project icon colours | `--icon-red` `#ef4444`, `--icon-orange` `#f59e0b`, `--icon-yellow` `#eab308`, `--icon-green` `#22c55e`, `--icon-teal` `#14b8a6`, `--icon-blue` `#3b82f6`, `--icon-purple` `#8b5cf6`, `--icon-pink` `#ec4899`, `--icon-gray` `#71717a` | one palette in both themes; the tile is the colour at 16 % ([Project icon](spec/projects-and-board.md#project-icon)) |
| Avatars | `--avatar-0` … `--avatar-5` (`#2f9e44 #d9480f #9c36b5 #1971c2 #c2255c #0c8599`), `--avatar-fg` `#ffffff` | PR author avatars, both themes |
| Files tree | `--tree-guide`, `--tree-guide-on`, `--tree-ignored` | light `rgba(0,0,0,.07)`, `.42`, `.42`; dark `rgba(255,255,255,.07)`, `.4`, `.4` |
| File types | `--ft-ts`, `--ft-tsfill`, `--ft-react`, `--ft-js`, `--ft-jsfill`, `--ft-json`, `--ft-md`, `--ft-docker`, `--ft-git`, `--ft-env`, `--ft-rc`, `--ft-yml`, `--ft-img`, `--ft-sh`, `--ft-lock`, `--ft-lib`, `--ft-tstext`, `--ft-jstext` | `ui/FileIcon` colours, each with a light and a dark value (`--ft-tstext` and `--ft-jstext` are light-only) |

## Other tokens

| Token | Value | Use |
| --- | --- | --- |
| `--find-hit` | `rgba(255,200,61,.45)` | a find match in the log, both themes |
| `--find-current` / `--on-find` | `#ffc83d` / `#1b1b1f` | the current find match and its text |
| `--introGlint` | `rgba(255,255,255,.7)` | the light over the helmet in the intro |
| `--providerClaude` | `#d97757` | the Claude provider mark |
| `--chartClaude` | `#eb6834`, dark `#d95926` | Claude in a chart |
| `--chartCodex` | `#2a78d6`, dark `#3987e5` | Codex in a chart |
| `--chartPlain` | `#8a8a8f`, dark `#98989d` | a chart with one series |
| `--column-ink` / `--column-rest` / `--column-hover` | `#000000` / `0.63` / `0.85` light; `#ffffff` / `0.64` / `0.87` dark | Layout glyphs: one opaque colour with the glyph's opacity |
| `--video-stage` / `--on-video` | `#0c0c0d` / `#ffffff`, both themes | The stage a smoke run's video plays on, and the text over it |
| `--column-on` / `--column-off` | `0.86` / `0.58` light; `0.9` / `0.55` dark | Layout switches in the toolbar capsule: a column that is on (as `--fg`) and off (as `--fg3`) |
| `--os-controls-right`, `--os-strip` | from the Window Controls Overlay; `--strip-h` | Windows and Linux only: room for the OS caption buttons |

## Motion

`--motion-fast`, `--motion-nudge`, `--motion-enter-time`, `--motion-travel`, `--motion-flash`, `--motion-hold`,
`--motion-spin`, `--motion-ease`, `--motion-ease-move`, `--motion-enter`, `--motion-reveal`, `--motion-fade`,
`--motion-spinner` and `--motion-spinner-ticks`. Values and rules are in [motion.md](motion.md).

## Radii

The shared sheet uses `--sheet-radius` (14 px). Controls use `--c-r` and `--c-seg-r` from the
[control scale](#control-scale). The Kit shows the scale in use: 4, 5, 6, 7, 8, 9, 10, 12, 14 px. Shared components
fix their own radius, for example `ui/Popover` 12 px, `ui/ListCard` and `ui/OptionCard` 10 px, `ui/ModalDialog`,
`ui/ConfirmDialog` and `ui/Toast` 14 px, `ui/NoticeChip` and `Chip` 12 px (a pill).

## Phone

`mobile.css` imports `tokens.css` and adds, under `:root[data-touch]`:

- touch sizes for `l` (44 px high, 16 px padding, radius 12, `--control-fs-l: 15px`, icon 20, switch 51 × 31) and
  `xl` (50 px high, radius 14, `--control-fs-xl: 16px`), and `--control-min-target: 44px`;
- `--safe-top`, `--safe-bottom` from the safe-area insets, and `--gutter: 16px`;
- the diff text at phone scale: `--diff-family: var(--mono-family)`, `--diff-size: 12.5px`, `--diff-line: 19px`,
  `--diff-ligatures: none`;
- phone-only surfaces: `--swipe-archive` `#8e8e93`, `--scrim` (`rgba(0,0,0,.32)` / `.5`), `--sheet` (`#ffffff` /
  `#2a2a2a`), `--bar` (`rgba(247,247,248,.95)` / `rgba(34,34,34,.94)`), and a darker `--shadow` (`.5`) in dark;
- `--c-fw` and `--c-fw-solid` (500 for `l`, 600 for `xl`).
