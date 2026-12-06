# Quick Clinic design system

The interface should read like a well-run neighbourhood clinic: calm, plain, warm, trustworthy. The
visual world is a clinic desk: a muted sage-stone ground, paper panels one clear step lighter (never
pure white), bottle-green ink for anything you can act on, hairline rules instead of heavy boxes, and
a letterhead serif for page titles. Colour is spent on meaning (status), never on decoration. The
page ground is never white or near-white; the top bars and cards sit on paper above it.

Tokens live in `src/app/globals.css`. Never use raw Tailwind palette classes (`blue-600`,
`gray-500`, `emerald-50`, `text-white` on a token fill, and so on) in components.

## Colour tokens

| Use | Class |
| --- | --- |
| Page ground (sage-stone, `#e3e8de` light / `#0d1310` dark) | `bg-background` |
| Panels, cards, inputs, top bars (paper, `#f5f6f2` light) | `bg-card` |
| Quiet fills (hover rows, segmented control track, skeletons) | `bg-muted` |
| Body text / secondary text | `text-foreground` / `text-muted-foreground` |
| Brand action (buttons, links, selected state) | `bg-primary text-primary-foreground`, `text-primary` |
| Selected / active tint | `bg-accent text-accent-foreground` |
| Hairlines / control borders | `border` (uses `border-border`) / `border-input` |
| Status: done, confirmed | `text-success`, `bg-success-soft`, `border-success-line` |
| Status: needs attention, pending | `text-warning`, `bg-warning-soft`, `border-warning-line` |
| Status: failed, cancelled, destructive | `text-danger`, `bg-danger-soft`, `border-danger-line` |
| Status: informational, completed, rescheduled | `text-info`, `bg-info-soft`, `border-info-line` |
| Text on a solid status fill | `text-{status}-foreground` |
| One warm highlight ("today", step labels) | `text-clay` |

All text pairs are at least 4.5:1 on both the ground and the panels, in light and dark (body text
13:1, secondary text 6.4:1 on the ground). Dark mode is automatic through the tokens; do not
add `dark:` colour classes.

## Type

- UI text: Public Sans (`font-sans`, the default).
- Page and section titles (`h1`, `h2`): Source Serif 4, applied automatically. Card titles and
  labels stay in the sans. If an `h2` must be sans (sidebar headings, footer columns) add
  `font-sans tracking-normal`.
- Scale: page title `text-2xl sm:text-3xl`; section title `text-lg` (card) or `text-2xl` (page
  section); body `text-sm`/`text-base`; meta `text-xs text-muted-foreground`.
- Numbers in tables, times and money: `tabular-nums`. Money: `formatRupees()` from `@/lib/utils`.
- Doctor names: `doctorDisplayName()` from `@/lib/utils` (never prefix "Dr." by hand).
- No uppercase tracking-wide micro-labels. No gradient text. No emoji anywhere in the UI.

## Shape and depth

- Radius: controls `rounded-md` (8px), cards and panels `rounded-xl` (14px), chips `rounded-full`.
- Elevation: cards use a border only (`Card` has no shadow). Popovers and dialogs use
  `shadow-lg`/`shadow-xl`. Never a border plus a wide soft shadow on the same card.
- No glass (`backdrop-blur`), no gradients, no coloured glows, no one-sided accent borders.

## Spacing

Tailwind's 4px scale. Page container comes from the layout (`max-w-7xl`, `px-4 sm:px-6 lg:px-8`,
`py-6 sm:py-8`). Between page sections `space-y-8`; inside a card `gap-4`/`gap-6`; form fields
`gap-2` between label and control, `gap-4`/`gap-5` between fields.

## Shared components (use these, do not restyle per page)

- `PageHeader` (`@/components/general/PageHeader`): the page's only `h1`, a one-line description,
  and right-aligned actions.
- Pages do not add their own outer padding or `max-w-7xl` container; the area layout provides both.
  Narrow form pages may use `max-w-4xl mx-auto`.
- `StatStrip`: a ruled row of key numbers. Use instead of a grid of coloured stat cards.
- `Card` family: one panel style. Do not nest cards. A list inside a card uses `divide-y` rows.
- `Button` variants: `default` (one primary action per area), `outline` (secondary),
  `ghost` (tertiary, toolbar), `destructive-outline` (cancel/reject beside other actions),
  `destructive` (only to confirm a destructive dialog), `success` (rare), `link`.
  Sizes `sm` (h-9), `default` (h-10), `lg` (h-11). Never put a `<Button>` inside a `<Link>`;
  use `<Button asChild><Link/></Button>`.
- `Badge` variants: `success`, `warning`, `destructive`, `info`, `secondary`, `outline`.
  `StatusBadge` maps appointment statuses to these.
- `EmptyState`: icon, title, one sentence that says what to do next, optional action. It draws no
  box of its own.
- `LoadingSpinner label="Loading your appointments"`: always say what is loading.
- `DetailList`: label/value pairs on detail pages; empty values are skipped.
- `ConversationList`: the ruled list of chat threads.
- `AppTopBar` / `AppSidebar` / `PublicHeader`: the signed-in and public shells.

## Screenshots

`docs/ui/before/` and `docs/ui/after/` hold the same pages before and after the sage-stone pass
(1440px wide unless the file name says 390).

## Copy

- Plain, specific, second person. Say what happened and what to do next.
- Errors: name the problem and the recovery ("We could not load your appointments. Refresh the
  page to try again."), never raw exception text or "Something went wrong!".
- Empty states: say why it is empty and offer the next step.
- Buttons are a verb and an object ("Book this slot", "Upload document").
- No marketing superlatives, no "seamless", "revolutionize", "cutting-edge", no fake numbers.

## Motion

- Only `transform` and `opacity` (plus colour). Durations 150 to 250ms, `ease-out`
  (`--ease-out`). Drawers use `--ease-drawer`. Buttons scale to 0.97 on press.
- No stagger cascades on dashboards, no entrance animation on every card, no infinite pulsing or
  pinging decoration. `animate-fade-in` once per page section at most.
- `prefers-reduced-motion` is honoured globally (CSS) and by Framer Motion (`MotionConfig`).

## Accessibility

- Every control has a visible label or an `aria-label`; icon-only buttons are 40px square.
- Focus is a 3px ring in `ring-ring/30`-`/40`, never removed.
- Status is never colour alone: badges carry text and an icon.
- One `h1` per page (from `PageHeader`), headings in order.
