# Design System

A dark, editorial studio: graphite surfaces, a single brass accent, dense but calm. Built with Tailwind v4 `@theme` tokens (`src/app/globals.css`) and a small set of primitives (`src/components/ui/primitives.tsx`).

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `ink-950` → `ink-100` | `#0b0c0e` → `#e6e8eb` (11 steps) | backgrounds (950–850), borders (800–700), muted text (500–300), text (200–100) |
| `brass-500` / `400` / `600` | `#c8a24a` / `#d6b566` / `#a9863a` | primary actions, active nav icon, selected clips, costs |
| `ok` / `warn` / `err` / `info` | `#5fb98a` / `#d9a441` / `#e0675f` / `#6a9fd8` | status badges and notices only |
| Radius | 4 px (`sm`), 6 px (`md`) | controls / cards |
| Type | system sans with tabular numerals; `.timecode` mono for times, sizes and money | |

Base text is 13 px; section labels are 11 px uppercase with 0.08 em tracking. One accent colour on screen at a time.

## Primitives

`Button` (primary, secondary, ghost, danger; sm/md; loading), `Input`, `Textarea`, `Select`, `Label`, `Field` (label + hint), `Badge` (neutral, ok, warn, err, info, brass), `SectionTitle`, `PageHeader`, `Notice`, `Empty`.

## Layout

- Studio shell: left sidebar (navigation + credit balance), content on `ink-950`.
- Storyboard: scene grid left, inspector right, plan panel collapsible.
- Editor: assets left, preview centre, properties right, timeline bottom; panels collapse and the timeline height is resizable.

## Accessibility

Visible focus rings, labelled icon buttons, `role="alert"` on errors, keyboard shortcuts in the editor (Space play/pause, S split, Delete or Shift+Delete for ripple delete, ⌘/Ctrl+Z undo, ⌘⇧Z or Ctrl+Y redo, ⌘/Ctrl+D duplicate, arrow keys step a frame, Shift+arrow a second), native `<dialog>` for approval, colour is never the only signal (badges carry text).
