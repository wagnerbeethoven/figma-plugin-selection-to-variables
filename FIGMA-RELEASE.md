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

Optionally merge near-identical colors: similar shades alias to the most used one (variables only; styles keep their values). Applying then changes layer colors slightly.

Review lists are paginated for large selections. Names and inclusion choices are preserved across matching rescans, and changed values are flagged for review.

Reuse matches names in the selected collection and mode. Existing variables are not automatically renamed or migrated. Review semantic suggestions before creating assets.

## Release notes

Version 1.4.0

- Added primitive and semantic naming with shared primitive aliases.
- Added token/style search and paginated review that preserves edits and inclusion.
- Added optional merging of near-identical colors (Off/Low/Medium/High) and a preview of how many layers will be bound.
- Added export to DTCG / Style Dictionary, CSS variables and Tailwind config, plus an undo for the last application to layers.
- Added a consistency report, optional snapping of font sizes and radii to a standard scale, and binding to existing variables with the same value.
- Added a second-mode workflow (for example Dark) from matching frames.
- Added creation validation, retryable previews and persistent application results.
- Improved the Design Guide with section choices, final spacing values, full token paths and primitive references.
- Added translated documentation, generation progress and unavailable-font warnings.
- Improved startup/scan recovery, keyboard focus, partial group selection and theme contrast.
- New sessions start with Selection Variables / Base, with editable destinations.

Existing variables are not automatically renamed or migrated; reuse now matches names in the chosen collection rather than merging different roles by equal value.

## Publication status

Local package version: 1.4.0. Figma's numerical version history is a separate publication counter.
The compiled files are `dist/code.js` and `dist/ui.html`; import `manifest.json` for development.
Final visual/assistive validation in Figma remains pending. Preflight is not transactional rollback for unexpected Figma API failures.
