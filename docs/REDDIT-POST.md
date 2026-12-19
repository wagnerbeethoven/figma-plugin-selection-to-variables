# Reddit post — Selection to Variables

Before posting: read the subreddit rules on self-promotion and plugin posts. Some communities allow them only on certain days or in a pinned thread. Post the video natively (upload it) when the subreddit allows it, and put the Community link in the text, not as the only content.

Suggested places: r/FigmaDesign, r/figma, r/UI_Design (check each one's rules).

## Title options

1. I built a free Figma plugin that turns the values in your frames into variables and design tokens
2. Tired of retrofitting variables onto old files, so I made a plugin that does it from a selection (free)
3. Made a free plugin: scan a frame, review color roles, get primitive + semantic variables

## Body

```
I'm a designer, and every time I inherit a file with hard-coded colors and spacing, retrofitting variables by hand takes ages. So I built a plugin for it. It's free.

Selection to Variables scans a frame (or the whole page) and finds colors, typography, sizes, spacing, radii and effects. You review the result, then it creates variables and styles for you.

What it does:
- Two naming styles: primitive (shared values) or semantic (text, background, surface, border, icon, action) where the semantic variables alias the primitives
- Suggests a role for each color from how it's used (a text fill, a stroke, a small icon, a big background), and you confirm per group
- New variables get scopes that match their use, a web code syntax and a description with the layers they came from. Primitives are hidden from publishing
- Re-scan after a redesign and it updates variables with the same role path instead of duplicating them
- Builds a Dark mode from a matching frame, aliasing the primitives
- Consistency report: a 0-100 score, near-duplicate colors, off-scale font sizes and spacing, and WCAG contrast for text
- Exports DTCG/Style Dictionary JSON, CSS variables or a Tailwind config
- Generates a design guide frame on the canvas

It never changes existing variables on its own, and there's an undo for the last application to layers.

Figma Community: <link>

I'd really like feedback, especially on how you name your semantic tokens and what's missing for your workflow. What would make you use something like this on a real project?
```

## First comment (post right after)

```
A few details in case they help:
- Everything runs inside Figma, no network access.
- The interface is in English, Portuguese and Spanish; token names are always in English.
- Merging near-identical colors is optional and off by default, because it changes layer colors slightly.
- Known limit: the plugin judges text contrast only against solid backgrounds. Gradients, images and translucent layers are skipped and counted.
```

## Replying to comments

- Answer questions about how it works with specifics, and thank people for criticism.
- Do not argue about naming conventions: ask what convention they use, because that is the feedback you want.
- If someone asks for a feature that already exists, link the Community page section instead of repeating the post.
