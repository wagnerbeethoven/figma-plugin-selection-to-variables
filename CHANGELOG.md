# Changelog

All notable changes to **Selection to Variables** are documented here.  
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

---

## [1.4.0] — 2026-12-19

### Internal

- Message types between the UI and the backend moved from `src/code.ts` to `src/shared/protocol.ts`. `UiMessage` is what the backend handles; `BackendMessage` is what it posts, sent only through `postToUi` and handled by a typed `BackendHandlers` map in the UI.
- UI flow tests run the real UI bundle in a happy-dom document instead of a hand-written DOM double (new dev dependency `happy-dom`).
- `src/shared/i18n.ts` (975 lines) split into one file per language in `src/shared/locales/`; `i18n.ts` keeps the locale list and `t()`.
- `src/ui.ts` (1317 lines) split into `ui/ui-wizard`, `ui-actions`, `ui-destination`, `ui-render`, `ui-messages` and `ui-locale`; the entry file keeps the event wiring and startup. The two values that were module-level `let`s moved into `review`.
- `src/code.ts` (1050 lines) split into `backend/session`, `scan`, `variables`, `styles` and `binding`; the entry file keeps only startup and message routing. Removed three UI handlers for messages the backend never sent.
- Styles moved from `src/ui.html` to `src/ui.css` and are inlined into `dist/ui.html` by the build; the watch test covers CSS changes. GitHub Actions runs `npm run check` and `npm run build` on every push and pull request.
- Source split into `src/backend`, `src/shared` and `src/ui`; docs moved to `docs/`; local settings are no longer tracked.
- Added ESLint (`npm run lint`), `npm run typecheck` and `npm run check`; removed the dead code the linter found.

### Fixed

- Primitive color names no longer carry a hash on almost every color. The scan keeps colors at 3 decimals, and the old rule compared them with the unrounded 8-bit value, so `#F2F8F5` became `white-f2f8f5-3uatjp`. Now only colors outside 8-bit keep a hash. Variables created under the old rule are still found and reused.
- Re-running on a file that already has color primitives no longer reports "Primitive conflicts with existing value": values read back from Figma (single precision) are compared with a small tolerance.

### Added

- Primitive and semantic naming modes, purpose-specific numeric tokens and shared primitive aliases.
- Search by token/style name, category and source layer; preserved edits and inclusion across rescans.
- Paginated token/style review (50 cards) and creation/design-guide previews (100 rows).
- Read-only creation preview and validation before known-conflict mutations, with retry after an unanswered preview.
- Configurable design-guide sections, final spacing values, full token paths and primitive references.
- Documentation headings in English, Brazilian Portuguese and Spanish; generation progress, completed-frame counts and unavailable-font warnings.
- Persistent creation summaries and per-layer/property application failures.
- "Merge near-identical colors" option (Off, Low, Medium, High). Colors within a perceptual distance (OKLab) alias to the most used one; alpha must match. Applies to variables only; color styles keep their original values.
- Creation preview shows how many properties and layers "Create and apply" will bind.
- Consistency report shows a 0-100 score and can be copied as Markdown or downloaded as CSV.
- New variables get scopes that match their use (text fill, frame fill, stroke, gap, corner radius, font size, and so on), a web code syntax such as `var(--semantic-color-text-primary)`, and new primitives are hidden from publishing. Variables that already exist are never changed.
- "Primitive color names" option (By value, By scale). By scale names primitives `primitive/color/blue/300`; the hex stays in the name only when two different colors fall on the same step or the name already holds another value.
- Color cards in the review step have a "role" select (Text, Background, Surface, Border, Icon, Action). Changing it updates the category, renames a generated semantic name, changes the scopes of the new variable, and survives rescans.
- Role suggestions: the scan records, for each color, how its uses are shaped (text, stroke, icon-sized or vector layers, large backgrounds, small controls with text, containers). The review shows "Look like text: 12" with a button to confirm each group, and a role select on every color group applies a role to the whole group (search first to act on what is visible).
- A color used in several ways is scoped for each of them (a role under a tenth of its uses is ignored); a role chosen by hand is used alone.
- In semantic naming, a token whose exact name does not exist now adopts the one existing variable with the same role path (a trailing disambiguation suffix or "default" state is ignored) and updates its value instead of creating a duplicate. Ambiguous matches are skipped, and the preview lists what was matched.
- WCAG contrast in the consistency report: each text is judged against the opaque color behind it (a lower sibling that covers it, else the nearest ancestor fill), with large-text thresholds. The report lists failing pairs and the worst three, counts texts it could not judge (translucent, gradient or image behind), exports them to Markdown and CSV, and failing pairs lower the score.
- JSON and DTCG exports include each token's scopes, web code syntax and whether it is a hidden primitive (DTCG: flat `com.figma.scopes`, `com.figma.codeSyntax` and `com.figma.hiddenFromPublishing` keys under `$extensions`, as Figma's own export writes them; STROKE_COLOR is written STROKE). CSS and Tailwind are unchanged. The code syntax uses the same naming as the exported CSS variables.
- Semantic names for font sizes, line heights and radii no longer repeat the purpose word (`semantic/radius/button/primary` instead of `semantic/radius/button/radius/primary`). Names already created with the old form are not matched to the new ones.
- When the naming style changes between scans, names edited by hand keep their path and only the leading `primitive/` or `semantic/` follows the new style. Generated names are regenerated.
- New variables get a description with where they were seen (up to three source layers and the number of uses); new primitives say they are shared values. Existing variables keep their descriptions.
- Semantic names that collide are told apart by the value, not a hash: `default-9ebcb0` for colors, `padding-16` for sizes. Ties are numbered by id (`-2`), so the result never depends on scan order. Strings keep a hash. Role matching ignores these suffixes, so a re-scan still updates variables created with an older suffix when the match is unambiguous.
- In semantic naming, text content (strings) starts unchecked in the review, with a hint in the Typography tab. A choice made by the user survives rescans.
- The second mode now aliases a primitive when the base value is an alias, reusing the primitive when the value is unchanged and creating a hidden one otherwise.
- "Scan whole page" button next to "Scan selection". The scope stays until the next scan; following the selection (auto-refresh) switches back to the selection.
- Presets in Advanced (Conservative, Cleanup, Aggressive) set tolerance, scale snap, bind-to-existing and grid together; the selector shows "Custom" when options are changed by hand.
- Step 1 layout: scan buttons and status now come first; spacing grid and color aliases moved into the Advanced block; Step 3 export has its own titled section.
- Preset, color merge level and snap mode are now side-by-side radio buttons (segmented control) with shorter labels; the explanation moved to the help text.
- Review step: the consistency report sits above the tabs; "Show repeated tokens only" moved next to the search box; the search label became a placeholder; "Select all / Select none" and an "N of M included" count act on the active tab and respect the filters.
- "See affected variables" is now a table (status, variable, points to) with status pills instead of a text list.
- All collapsible blocks share one card style with a chevron, matching the footer sections.
- Buttons in the content area have an outline; the two scan buttons share one row; the status bar shows "Ready" in the chosen language at startup; target cards show how many items each will create; the undo action appears as a notice with the number of applied layers.
- The consistency report shows its score in the title, hides empty categories and fixes "()" for empty lists; the in-app "What's new" lists the new features.
- Whole-page scan asks for confirmation above 3000 layers; step panels announce their name when focused; forced-colors (high contrast) outlines for pills, cards and step dots.
- Consistency report also shows the score expected after applying the current options.
- The merge, scale-snap and bind-to-existing options now sit in a collapsible "Advanced" block that opens by itself when one of them is active.
- Export formats: JSON (default), DTCG / Style Dictionary, CSS custom properties and Tailwind config.
- "Undo last application" restores layers changed by Create and apply (fills, strokes, effects, style ids, radii, spacing, padding, text size/line height/styles). Created variables and styles are kept.
- Read-only consistency report in Review: unique colors and merge-distance counts, font sizes off the usual scale, spacing off a 4px grid, radii.
- Optional snap of font sizes and corner radii to a standard scale.
- Optional "Bind to existing variables with the same value": searches every collection, resolves aliases, binds instead of creating. Strings never match.
- Second mode (for example Dark): mark base frames, select the matching frames and write their values into the variables bound on the base layers. Layers are paired by name path and type, so extra layers do not shift the pairing.

### Changed

- Collection and mode start as `Selection Variables` and `Base` in every new session, with editing and existing destinations still available.
- Variable reuse matches names in the selected collection/mode. Equal values alone no longer merge different roles. Existing variables are not automatically renamed or migrated.
- Solid fills and strokes are collected/bound independently; style lookup follows alias chains and prioritizes semantic roles.
- Badge colors have explicit light/dark pairs; the accent follows Figma's effective theme.
- Compact-window layouts accommodate reduced width and zoom; documentation text is at least 12 px.

### Fixed

- Merge distances (0.5 / 1 / 1.5) are checked against Tailwind gray, slate, blue, red and green scales so adjacent steps (nearest pair 1.6) are never merged. The audit also flags near-duplicate color styles, which are not merged automatically.
- Variables created before tinted neutrals were named `gray/` (the old `blue/...` names) are reused instead of duplicated, as long as the name was not edited.
- Undo reports layers that were only partly restored, such as missing fonts.
- Faintly tinted neutrals (for example `#E5E7EB`, `#FFFFFE`) are named `gray/` or `white` instead of `blue/` or `yellow/`.
- Design Guide type-sample rows no longer clip large samples; primitive color names in the guide hide the hex/hash tail, since the hex is shown beside them.
- Startup metadata and read-only previews no longer hold the mutation/scan queue.
- Scan completion releases controls directly; unanswered scans recover with a warning.
- Search now filters tokens as well as styles, without changing inclusion.
- Group checkboxes immediately reflect partial selections, including ancestors and other pages.
- Empty outputs no longer enable creation or block valid style outputs.
- Planning errors and accessible control names are translated into all three supported languages.
- Focus/page state survives group selection; guide section changes preserve focus and preview expansion.
- Loading spinners respect reduced motion; generated guides expose loading and recovery states.
- Export detects duplicate/path collisions and treats prototype-like path names safely.
- Watch builds regenerate the final HTML after script or template changes.

### Validation and limits

- Automated tests, TypeScript and production build are checked for this release.
- Final rendered, keyboard and assistive validation inside Figma remains pending.
- Preflight handles known conflicts; unexpected Figma API errors do not have transactional rollback.

---

## [1.2.0] — 2026-05-17

### Added

- **Internationalization (i18n)** — UI and all plugin messages are now available in English, Brazilian Portuguese, and Spanish. Language is auto-detected from the browser/OS locale and can be changed manually via a selector in the header. The selected language persists between sessions.
- **About dialog** — New info button in the header opens a modal with plugin description, version, build date, and links to the creator's website, Linktree, and email. Links open in the system browser via `figma.openExternal`.
- **DTCG-aligned token naming** — Token paths now follow the [Design Tokens Community Group](https://design-tokens.github.io/community-group/) naming convention (e.g. `spacing/gap`, `border-radius`, `dimension/icon/width`).
- **3-step wizard UI** — Replaced single-screen layout with a guided Configure → Review → Create flow. Includes tab navigation (Variables, Text styles, Color styles, Effect styles) and step indicators.
- **Adaptive theme colors** — Dark mode uses `#f0c24a` (amber) as the accent color (~8:1 contrast ratio against dark text). Light mode keeps `#007a7a` (teal). All accent-dependent surfaces, text, and animations adapt accordingly.

### Fixed

- `paragraphSpacing` was always `0` for mixed-text segments (read from `getStyledTextSegments`); now correctly inherits `node.paragraphSpacing`.
- `postCollectionsData()` was not awaited in `createVariables`, silently swallowing errors. Now properly awaited.
- Color collision when applying styles: a matching candidate could overwrite fills on the wrong node.
- Sandbox crashes caused by spread syntax (`{...obj}`) and `null.addEventListener` in certain Figma sandboxes.
- Async Figma APIs (`setFillStyleIdAsync`, `setEffectStyleIdAsync`, `getLocalTextStylesAsync`, `getLocalPaintStylesAsync`, etc.) were called synchronously — now all use the correct async variants required for `dynamic-page` document access.

### Changed

- **Performance** — Variable-binding node traversal replaced `Array.find()` per-node (O(n²)) with pre-built `Map` lookups (`colorByRgbaKey`, `itemById`), reducing binding time on large selections.
- **Accessibility overhaul**:
  - Toast notifications: `role="status"` + `aria-live="polite"` + `aria-atomic="true"`.
  - Status text: `aria-live="polite"`.
  - Step indicators: `role="button"` + `tabindex="0"` + Enter/Space keyboard support + `aria-current="step"` on the active step + `aria-disabled` on locked steps.
  - Tab list: `role="tablist"`, tabs have `role="tab"` + `aria-selected` (synced on change) + `aria-controls`. Tab panels have `role="tabpanel"` + `aria-labelledby`. Arrow key (←/→/Home/End) navigation follows the ARIA Authoring Practices Guide.
  - Collapsible group headers: `role="button"` + `tabindex="0"` + `aria-expanded` + `aria-controls` + Enter/Space support.
  - Input name fields: `aria-label` on all card builders.
  - Decorative elements: `aria-hidden="true"` on color chips and status dot.
  - `<html lang>` attribute updates dynamically with locale changes.
  - Focus ring: replaced bare `outline: none` with a `box-shadow` visible indicator on all inputs, selects, and link cards (WCAG 2.4.7).
- `window.onmessage` assignment replaced with `window.addEventListener("message", …)`.
- All `console.log` statements removed from production bundles.
- Build process injects `PLUGIN_VERSION` and `PLUGIN_BUILD_DATE` as compile-time constants via esbuild `define`.

### Removed

- Dead `formatTypes` function and its `void formatTypes` suppress-hack in `ui.ts`.

---

## [1.0.0] — 2026-03-15

Initial community release.

- Scan Frames, Groups, and Sections to extract color, text, and size tokens.
- Create Figma variables (COLOR, STRING, FLOAT) and bind them back to selected nodes.
- Create text styles, color styles, and effect styles from scanned tokens.
- Export tokens as a DTCG-compatible JSON file.
- Persist collection name, mode name, and display preferences via `figma.clientStorage`.
- Auto-scan on selection change (debounced, opt-in).
- Semantic inference for token names based on node context (role, state, category).
