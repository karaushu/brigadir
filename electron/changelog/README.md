# Changelog

What changed in Brigadir, written for the person who uses it. The entries are the source of the app's list of changes.

- `next/` holds the changes that are not released yet, one file per change. `X.Y.Z/` holds those of a released version.
- One file per change keeps parallel pull requests free of merge conflicts.

## When to add an entry

Add one in the same pull request when a person will notice the change: a new feature, a different way to do something,
a visible gain in speed. Skip minor fixes, tests, refactoring, documentation and prompts to agents.

Look through `next/` first. When an entry about the same thing is there, edit it instead of adding a second one: the
person reads what the version brings, not how it was built.

## The file

`next/<what-changed>.json`, a name in lowercase words with hyphens:

```json
{
	"kind": "new",
	"glyph": "tasks",
	"en": { "title": "Tasks by stage", "text": "The sidebar groups tasks by status." },
	"uk": { "title": "Задачі за етапами", "text": "Сайдбар групує задачі за станом." }
}
```

| Field      | What                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------- |
| `kind`     | `new`, `improved`, or `fixed` for a fix that people were waiting for                           |
| `glyph`    | a name from `apps/desktop/src/renderer/ui/Glyph.tsx`                                           |
| `main`     | the place, from 1, among the few changes that define the version; leave it out otherwise       |
| `en`, `uk` | `title`: up to 50 characters, no full stop. `text`: one or two sentences, up to 160 characters |

The text follows [the UI copy guide](../../docs/ui-copy.md) and [the glossary](../../docs/glossary.md): it says what
the person can do now, without promotion or names from the code. `apps/desktop/src/renderer/changelog.test.tsx` checks
every file.

At a release, `next/` becomes the folder of the version ([Releasing](../../docs/guides/releasing.md#4-releasing)).
