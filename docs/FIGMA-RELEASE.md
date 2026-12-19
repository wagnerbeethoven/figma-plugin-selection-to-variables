# Figma Community — Selection to Variables 1.4.0

Copy each block below into the matching field of the plugin's publish form in Figma. Nothing outside the blocks needs to be pasted.

## Name

```
Selection to Variables
```

## Tagline

```
Turn the values in your frames into variables, styles and design tokens.
```

## Description

```
Selection to Variables turns the values already used in your frames into reusable variables, styles and design tokens.

Scan a selection (Groups, Frames, Sections) or the whole page to find colors, typography, dimensions, spacing, corner radii and effects. Search the results, review the names and choose what to include before anything is created or applied.

NAMING
Choose primitive naming for shared values, or semantic naming for roles such as text, background, surface, border, icon and action. Semantic variables alias shared primitives, so the library has two clear layers. Token paths stay in English; the interface is available in English, Portuguese (BR) and Spanish.

WHAT YOU CAN DO
- Create or reuse variables in a collection and mode you choose.
- Create color, text and effect styles, using compatible variables where available.
- Apply the reviewed variables and styles to the selected layers, with an undo for the last application.
- Add a second mode (for example Dark) from matching frames; it aliases the primitives instead of holding raw values.
- Export tokens as DTCG / Style Dictionary JSON, CSS variables or a Tailwind config.
- Generate editable documentation frames for colors, typography, spacing, radii and effects.

BUILT FOR A CLEAN LIBRARY
- New variables get scopes that match their use (a text color only shows up in text fill pickers) and a web code syntax such as var(--semantic-color-text-primary).
- Primitives are hidden from publishing, so people using your library pick from the semantic layer.
- New variables carry a description with the layers they were found in.
- In the review, each color has a role. The plugin suggests roles from how each color is used, and you confirm them one group at a time.
- Primitive colors can be named by value (blue/300-3b82f6) or by scale (blue/300).
- Colliding semantic names are told apart by their value (default-9ebcb0, padding-16), not by a random hash.
- In semantic naming, interface text starts unchecked, so you only turn the strings you want into variables.

CONSISTENCY REPORT
Read a 0–100 consistency score, the score expected after your chosen cleanup, colors that would merge, font sizes and spacing off the usual scale, near-duplicate color styles and WCAG AA contrast between text and the color behind it. Copy the report as Markdown or download it as CSV.

CLEANUP YOU CONTROL
Presets (Conservative, Cleanup, Aggressive) set the options together, and the Advanced block exposes each one: spacing grid, color aliases, binding to existing variables with the same value, snapping font sizes and radii to a standard scale, and merging near-identical colors. Merging aliases similar shades to the most used one (variables only; styles keep their values), so applying it changes layer colors slightly.

SAFE TO RE-RUN
- A creation preview checks names, values, types and conflicts before anything is created.
- Names and inclusion choices survive matching rescans, and changed values are flagged.
- In semantic naming, a rescan after a redesign updates existing variables with the same role path instead of duplicating them. Ambiguous matches are skipped and shown in the preview.
- Existing variables never get new scopes, code syntax or visibility, and are never renamed automatically.
```

## Release notes

```
Version 1.4.0

New
- Semantic naming now aliases shared primitives. Re-scanning after a redesign updates variables with the same role path instead of duplicating them; ambiguous matches are skipped and shown in the preview.
- New variables get scopes that match their use, a web code syntax and a description with where they were found. Primitives are hidden from publishing.
- Color roles in the review (Text, Background, Surface, Border, Icon, Action), suggested from how each color is used, with batch apply per group.
- Optional scale naming for primitive colors (blue/300).
- Consistency score with Markdown/CSV export, WCAG AA contrast check for text, and a table of affected variables.
- Cleanup presets, whole-page scan, optional snapping of font sizes and radii to a standard scale, and binding to existing variables with the same value.
- Optional merging of near-identical colors (Off/Low/Medium/High) with a preview of how many layers will be bound.
- Second-mode workflow (for example Dark) from matching frames, aliasing primitives.
- Export to DTCG / Style Dictionary (with scopes, code syntax and visibility), CSS variables and Tailwind config.
- Undo for the last application to layers.
- Design Guide with section choices, final spacing values, full token paths, primitive references, progress and font warnings.
- Search and paginated review that keep your edits and choices.
- Names you edited by hand keep their path when you switch between primitive and semantic naming.

Improved
- Colliding semantic names are told apart by value (default-9ebcb0, padding-16) instead of a hash.
- In semantic naming, interface text starts unchecked in the review.
- Primitive color names no longer carry a hash unless the color is outside 8-bit.
- Semantic names for font sizes, line heights and radii no longer repeat words.
- Better startup and scan recovery, keyboard focus, partial group selection and theme contrast.

Good to know
- Existing variables keep their scopes, code syntax, visibility and names. Variables created with 1.3.0 that have a different name may be matched by role path or created again next to the old ones; check the preview before creating.
```

## Tags

```
variables, design tokens, design system, styles, tokens, dtcg, color, typography, spacing, audit
```

## Before publishing

- `npm run build` writes `dist/code.js` and `dist/ui.html`, the files Figma uses.
- The package version is 1.4.0. Figma's own version history is a separate counter.
