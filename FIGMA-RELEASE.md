# Figma Community — Selection to Variables 1.4.0

## Description

Selection to Variables turns values from existing Figma frames into reusable variables, styles and design tokens.

Scan Groups, Frames and Sections to find colors, typography, dimensions, spacing, corner radii and effects. Search the results, review names and choose which items to include before creating or applying assets.

Choose primitive naming for shared values, or semantic naming for contextual roles that reference shared primitives. Token paths stay in English while the interface is available in English, Portuguese (BR) and Spanish.

What you can do:
- Create or reuse variables in a chosen collection and mode.
- Create color, text and effect styles, using compatible variables where available.
- Apply reviewed variables and styles to the selected layers.
- Export reviewed tokens as structured JSON with primitive references.
- Generate editable documentation frames for colors, typography, spacing, radii and effects.

The creation preview checks names, values, types and primitive conflicts before creating variables. The design guide lets you choose sections and shows final spacing values, full token names and primitive references, with generation progress and font warnings.

Scan the selection or the whole page, then read a consistency report: a 0-100 score, the score expected after your chosen cleanup, colors that would merge, font sizes and spacing off the usual scale, and near-duplicate color styles. Copy the report as Markdown or download it as CSV.

Cleanup presets (Conservative, Cleanup, Aggressive) set the options together; the Advanced block exposes each one: spacing grid, color aliases, binding to existing variables with the same value, snapping font sizes and radii to a standard scale, and merging near-identical colors.

New variables get scopes that match their use (a text color only appears in text fill pickers), a web code syntax such as `var(--semantic-color-text-primary)`, and primitives are hidden from publishing so library users pick the semantic layer. Primitive colors can be named by value (`blue/300-3b82f6`) or by scale (`blue/300`). In the review, each color has a role (Text, Background, Surface, Border, Icon, Action); the plugin suggests roles from how each color is used and you confirm them one group at a time.

Optionally merge near-identical colors: similar shades alias to the most used one (variables only; styles keep their values). Applying then changes layer colors slightly.

Review lists are paginated for large selections. Names and inclusion choices are preserved across matching rescans, and changed values are flagged for review.

Reuse matches names in the selected collection and mode. Existing variables are not automatically renamed or migrated. Review semantic suggestions before creating assets.

## Release notes

Version 1.4.0

- Added primitive and semantic naming with shared primitive aliases.
- Added token/style search and paginated review that preserves edits and inclusion.
- Added optional merging of near-identical colors (Off/Low/Medium/High) and a preview of how many layers will be bound.
- Added export to DTCG / Style Dictionary, CSS variables and Tailwind config, plus an undo for the last application to layers.
- Added whole-page scan, cleanup presets, a consistency score with Markdown/CSV export and a table of affected variables.
- Added a consistency report, optional snapping of font sizes and radii to a standard scale, and binding to existing variables with the same value.
- Added a second-mode workflow (for example Dark) from matching frames; it aliases primitives instead of holding raw values.
- New variables get scopes, a web code syntax and hidden primitives. Added optional scale naming for primitive colors.
- In semantic naming, re-scanning after a redesign updates existing variables with the same role path instead of creating duplicates; ambiguous matches are skipped and shown in the preview.
- The consistency report checks WCAG AA contrast between text and the color behind it, and lists the worst pairs.
- New variables carry a description with the layers they were found in.
- JSON and DTCG exports now carry scopes, web code syntax and primitive visibility.
- Added color roles in the review, with suggestions from layer shape and batch apply per group.
- Added creation validation, retryable previews and persistent application results.
- Improved the Design Guide with section choices, final spacing values, full token paths and primitive references.
- Added translated documentation, generation progress and unavailable-font warnings.
- Improved startup/scan recovery, keyboard focus, partial group selection and theme contrast.
- New sessions start with Selection Variables / Base, with editable destinations.

Existing variables are never changed by the new scopes, code syntax or visibility settings, and are not automatically renamed or migrated (switching primitive color names from value to scale creates new variables); reuse now matches names in the chosen collection rather than merging different roles by equal value.

## Publication status

Local package version: 1.4.0. Figma's numerical version history is a separate publication counter.
The compiled files are `dist/code.js` and `dist/ui.html`; import `manifest.json` for development.
Final visual/assistive validation in Figma remains pending. Preflight is not transactional rollback for unexpected Figma API failures.
