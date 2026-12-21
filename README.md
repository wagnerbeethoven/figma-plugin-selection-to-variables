# Selection to Variables

![Selection to Variables preview](assets/img/thumbnail.png)

Selection to Variables is a Figma plugin that turns values already used in a design (colors, type, spacing, radii, effects) into variables, styles and design tokens, and shows how consistent those values are.

It scans the selection or the whole page, detects token candidates, merges near-identical ones, creates variables and styles, binds them back to the layers (with undo), and exports tokens as JSON, DTCG, CSS or Tailwind.

Current package version: `1.4.0`. See [release notes](CHANGELOG.md) and
[Figma Community publication text](docs/FIGMA-RELEASE.md).

## Overview

The plugin is designed to help transform unstructured design values into a more systematic setup inside Figma.

It can:

- scan `Groups`, `Frames`, and `Sections`
- detect token candidates from colors, text values, sizes, and spacing
- identify repeated values automatically
- suggest semantic naming
- create or reuse variables
- create or reuse text, color, and effect styles
- apply variables and styles back to the current selection
- scan the current selection or the whole page
- merge near-identical colors, snap font sizes and radii to a standard scale, and bind to existing variables with the same value
- report how consistent the scanned values are (score, off-scale values, near-duplicate styles) and export that report as Markdown or CSV
- write a second mode (for example Dark) from matching frames
- undo the last application to layers
- export reviewed tokens as JSON, DTCG / Style Dictionary, CSS variables or Tailwind config

## Features

- Variable creation and reuse
- Text style creation and reuse
- Color style creation and reuse
- Effect style creation and reuse
- Variable-aware style generation when compatible variables already exist
- Export as JSON, DTCG / Style Dictionary, CSS variables or Tailwind config
- Consistency report with a 0-100 score, projected score, Markdown/CSV export
- Cleanup presets (Conservative, Cleanup, Aggressive) and an Advanced block with the individual options
- Undo for the last application to layers
- Second mode (for example Dark) written from matching frames
- Interface in English, Brazilian Portuguese and Spanish
- Automatic repeated-token detection
- Semantic grouping for scanned values
- Optional auto-refresh when the selection changes
- Support for choosing an existing variable collection and mode or creating a new one

## How It Works

1. Configure (step 1): choose the collection, mode and naming. Open **Advanced** for the preset, color merge level, scale snap, grid, aliases and binding to existing variables.
2. Select one or more `Groups`, `Frames`, or `Sections` and click **Scan selection**, or click **Scan whole page**.
3. Review (step 2): read the consistency report, then check the tabs (colors, typography, sizes, effects). Search, filter repeated tokens, rename, and use Select all / Select none for the active tab.
4. Create (step 3): pick the outputs (variables, text, color and effect styles), check **See affected variables**, then use `Create`, `Create and apply`, or export a file. After applying, **Undo** restores the layers.
5. Optional (step 4): generate Design Guide frames in the canvas.

Merging colors, scale snap and grid snapping change layer values when applied; the preview shows how many properties and layers are affected. Color styles are not merged automatically.

## Variable naming and grouping

Choose **Primitive** or **Semantic** in the configuration step before scanning.
Changing this option rescans the current selection. Matching source properties keep
edited names and inclusion choices; changed values are flagged for review.
Token paths stay in English when the interface language changes.

- Primitive mode groups numbers by purpose: `primitive/spacing/16`,
  `primitive/radius/16`, `primitive/size/16`, and
  `primitive/typography/font-size/16` remain independent.
- Semantic mode suggests editable paths such as
  `semantic/spacing/button/padding` and
  `semantic/color/action/button/primary/default`. It creates aliases in the chosen
  collection pointing to shared values in the `Primitives` collection, mode `Value`.
- Component, role, and state inference prioritizes the nearest layer names.
  Suggestions are heuristics; review and rename them before creation.
- Palette names include deterministic value suffixes so different colors in the
  same hue/shade bucket cannot accidentally share a primitive. Conflicting
  suggestions also receive stable suffixes independent of traversal order.
- Spacing grid snapping affects spacing only, preserving typography, radii and
  dimensions. JSON export includes primitive roots and semantic references.
- Reuse matches names in the selected collection. Equal values alone do not merge
  tokens with different functions. Existing variables are not automatically renamed
  or migrated; rescanning an older document may produce additional variables.

The review supports search by name, group and source layer, collapsible variable
paths, and selection of visible items within a group. The repeated-only option is
a display filter and does not change inclusion choices.

The creation step previews new, unchanged and updated variables, including their
primitive references. Preview and creation use the same read-only validation plan;
name, value, type and primitive conflicts are checked before document mutations.
This validates known conflicts in advance; it is not a rollback transaction for
unexpected Figma API failures.

Solid fill and stroke colors are collected and bound separately. Style lookup
resolves alias chains and prefers matching semantic color roles. Results persist
in the creation step with counts and application failures by layer and property.

## What's new in 1.4.0

- Consistency report (score, off-scale values, near-duplicate color styles) with Markdown and CSV export.
- Merge near-identical colors (Off/Low/Medium/High), scale snap, bind to existing variables, presets and whole-page scan.
- Undo for the last application, second mode from matching frames, and export to DTCG, CSS and Tailwind.
- Reorganized layout: scan first, Advanced block, review toolbar with bulk selection, table of affected variables.
- Primitive and semantic naming, with shared primitive references.
- Search and pagination: 50 token/style cards per page and 100 preview rows.
- Read-only creation preflight, preview recovery and persistent operation results.
- Configurable design guide with final spacing values, full names and primitive references.
- Translated documentation, generation progress and unavailable-font warnings.
- Theme-aware badge colors, improved keyboard focus and group selection states.
- Default collection `Selection Variables` and mode `Base` on each new session.

Existing variables are not automatically migrated or renamed. Reuse now matches
names in the chosen collection; equal values do not merge different token roles.
The automated checks passed, but final visual and assistive validation in Figma
remains pending.

## Variable-Driven Styles

When compatible variables already exist, the plugin can use them while generating styles.

Supported bindings include:

- `Text styles`
  - `fontSize`
  - `lineHeight`
  - `letterSpacing`
  - `paragraphSpacing`
  - `fontFamily`
  - `fontStyle`
- `Color styles`
  - paint color
- `Effect styles`
  - color
  - radius
  - spread
  - offset X
  - offset Y

If no compatible variable is found, the plugin still creates the style using raw values.

## Install

```powershell
npm install
npm run build
```

Then in Figma Desktop:

1. Open `Plugins > Development > Import plugin from manifest...`
2. Select `manifest.json`
3. Open `Selection to Variables` from the Development plugins list

## Development

Build once:

```powershell
npm run build
```

Watch mode:

```powershell
npm run watch
```

Run the checks (`npm run check` runs all three):

```powershell
npm test
npm run typecheck
npm run lint
```

## Project Structure

- `src/code.ts`, `src/ui.ts`, `src/ui.html`, `src/ui.css` - the two entry points (plugin backend and UI), the UI template and its styles. `src/shared/protocol.ts` holds the message types between them. The build bundles them into `dist/`
- `src/backend/` - code that only runs in the plugin backend:
  - `session.ts` - state shared by the handlers and `postToUi` (`post.ts`, the only way to message the UI); `scan.ts` - scan and result payloads; `variables.ts` - preview and creation of variables and collections; `styles.ts` - text, color and effect styles; `binding.ts` - safe binding of variables and font loading
  - `scan-items.ts` collects token candidates (colors, text, sizes, spacing) from layers; `style-candidates.ts` reads and names text, color and effect styles
  - `value-helpers.ts`, `node-access.ts` - value helpers, type guards and typed access to node properties
  - `contrast-scan.ts` - WCAG contrast of text over its background
  - `second-mode.ts` - writes a second mode from matching frames; `undo-journal.ts` - snapshots and restore for the undo action
  - `design-guide.ts` - Design Guide generator; `operations.ts` - review selection helpers
- `src/shared/` - code used by both sides:
  - `variable-plan.ts` - pure preflight plan shared by preview and creation
  - `variable-meta.ts` - scopes and code syntax for new variables
  - `color-role.ts` - color roles and the rules that suggest them; `contrast.ts` - contrast math
  - `naming.ts`, `shared.ts`, `plan-errors.ts` - naming rules, common helpers and plan errors
  - `i18n.ts` (locale list and `t()`), `locales/en.ts`, `pt-BR.ts`, `es.ts` (one file per language), `guide-i18n.ts` - interface and documentation strings
- `src/ui/` - code that only runs in the plugin UI:
  - `ui-wizard.ts` (steps, tabs, counts), `ui-actions.ts` (scan, preview and creation requests, busy state, toasts), `ui-destination.ts` (collection, mode, grid and naming options, saved preferences), `ui-render.ts` (review and Design Guide rendering), `ui-messages.ts` (backend message handlers), `ui-locale.ts` (language)
  - `ui-context.ts` (types, DOM references, review state), `ui-cards.ts` and `ui-preview.ts` (review cards, pagination, creation preview), `ui-roles.ts` (role suggestions)
  - `ui-options.ts`, `ui-presets.ts`, `ui-audit.ts`, `ui-about.ts` (option readers, presets, report panel, About dialog), `ui-format.ts`, `ui-dom.ts` (formatting and browser helpers)
  - `audit.ts`, `presets.ts`, `review.ts`, `export-tokens.ts` - consistency report, cleanup presets, review reconciliation and JSON/DTCG/CSS/Tailwind output
- `tests/` - test files
- `docs/` - Figma Community publication text and the interface audits
- `assets/img/` - plugin icons and thumbnail
- `manifest.json` - Figma plugin manifest

## Notes

- The plugin reuses existing collections, modes, variables, and styles when names match
- Exports are generated from token names and build a nested token tree
- The UI supports reviewing and renaming tokens and styles before creation
- License: `MIT`

## Release Checklist

Before publishing or sharing a release:

- Run `npm run check`
- Run `npm run build`
- Confirm `manifest.json` points to the correct build files
- Reload the plugin in Figma and validate:
  - `Scan selection` and `Scan whole page`
  - `Export` in every format
  - `Create`
  - `Create and apply`
- Verify variables, text styles, color styles, and effect styles are being created correctly
- Review the README and package metadata before publishing

## Status

Automated checks pass (unit, backend and UI-flow tests with a Figma mock). Behavior inside Figma itself, in particular Create and apply, Undo, the second mode and the whole-page scan on large files, still needs manual validation before publishing.
