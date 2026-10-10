# Selection to Variables

![Selection to Variables preview](assets/img/thumbnail.png)

Selection to Variables is a Figma plugin for turning raw selection data into reusable design assets.

It scans selected layers, detects token candidates, exports JSON, creates variables, and generates reusable text, color, and effect styles.

Current package version: `1.4.0`. See [release notes](CHANGELOG.md) and
[Figma Community publication text](FIGMA-RELEASE.md).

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
- export reviewed tokens as JSON

## Features

- Variable creation and reuse
- Text style creation and reuse
- Color style creation and reuse
- Effect style creation and reuse
- Variable-aware style generation when compatible variables already exist
- JSON export for reviewed tokens
- Automatic repeated-token detection
- Semantic grouping for scanned values
- Optional auto-refresh when the selection changes
- Support for choosing an existing variable collection and mode or creating a new one

## How It Works

1. Select one or more `Groups`, `Frames`, or `Sections`
2. Click `Read selection`
3. Review:
   - `Selection tokens`
   - `Text styles`
   - `Color styles`
   - `Effect styles`
4. Choose which outputs you want to generate
5. Use `Create`, `Create and apply`, or `Export JSON`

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

Run tests and type-checking:

```powershell
npm test
npx tsc --noEmit
```

## Project Structure

- `src/code.ts` - plugin logic
- `src/ui.html` - UI template
- `src/ui.ts` - UI behavior
- `tests/` - test files
- `assets/img/` - plugin assets
- `manifest.json` - Figma plugin manifest

## Notes

- The plugin reuses existing collections, modes, variables, and styles when names match
- JSON export is generated from token names and builds a nested token tree
- The UI supports reviewing and renaming tokens and styles before creation
- License: `MIT`

## Release Checklist

Before publishing or sharing a release:

- Run `npm test`
- Run `npx tsc --noEmit`
- Run `npm run build`
- Confirm `manifest.json` points to the correct build files
- Reload the plugin in Figma and validate:
  - `Read selection`
  - `Export JSON`
  - `Create`
  - `Create and apply`
- Verify variables, text styles, color styles, and effect styles are being created correctly
- Review the README and package metadata before publishing

## Status

The project is in a strong working state and ready for continued refinement or public packaging.
