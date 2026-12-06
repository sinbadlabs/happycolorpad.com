# Happy ColorPad website colors

The approved palette is **Blush on Warm Paper (胭脂与暖纸)**. Deep berry identifies Happy ColorPad, blush gives the controls a warm and approachable character, and warm paper is the base for reading and browsing. Artwork, illustrations, and app screenshots supply the richest colors. [Website color system, issue #2](https://github.com/sinbadlabs/happycolorpad.com/issues/2) · [Brand identity, issue #57](https://github.com/sinbadlabs/colorpad/issues/57)

## Brand palette

[The `:root` block in `style.css`](../style.css) is the editable source for all color values and mappings. The three brand anchors below document the approved direction.

| Brand anchor | CSS palette token | Approved color | Use |
| --- | --- | --- | --- |
| Deep berry | `--palette-berry` | `#9B3857` | Wordmark treatment and primary action outline |
| Light blush | `--palette-blush-200` | `#F4AFC0` | Primary action fill with dark ink text |
| Warm paper | `--palette-paper` | `#FFFCF4` | Page background |

The CSS palette also records the approved berry tones for links and keyboard focus, blush tones for interaction and small highlights, white and tinted surfaces, dark ink, and two stone tones for borders.

## Semantic color tokens

| Role | Tokens | Use |
| --- | --- | --- |
| Brand | `--color-brand`, `--color-brand-highlight`, `--color-surface-brand` | Wordmark, title underline, and the download panel |
| Background and surfaces | `--color-background`, `--color-surface`, `--color-surface-muted`, `--color-surface-inset` | Page, white artwork and form surfaces, feature cards, and inset prompts |
| Art presentation | `--color-art-backdrop`, `--color-shadow` | Soft backdrop behind the homepage artwork and shared depth around raised elements |
| Text | `--color-text`, `--color-text-muted`, `--color-text-inverse` | Main text, secondary text, and white text on the dark skip link |
| Links | `--color-link`, `--color-link-hover` | Content and footer links, hover, and navigation emphasis |
| Edges | `--color-divider`, `--color-control-border` | Decorative dividing lines and boundaries for interactive controls |
| Primary action | `--color-action`, `--color-action-hover`, `--color-action-active`, `--color-action-border`, `--color-on-action` | Button fill, interaction states, outline, and label |
| Keyboard focus | `--color-focus`, `--color-focus-gap` | Berry outline and white gap. Forced-colors mode uses the system highlight. |
| Feedback | `--color-feedback` | Support and copy status messages, with explicit status wording |

## Usage

- Start with warm paper and dark ink. Keep berry on the wordmark, priority actions, and links where a visible cue serves a purpose. Reserve broad pale fills for sections and keep their saturation low alongside the artwork.
- Pair blush action fills with dark ink. Keep the dark boundary, distinct hover and pressed fills, and the offset keyboard outline. Keep text links underlined in reading areas. In the header, the current page keeps a solid underline while other navigation links use a dotted underline on hover.
- Use `--color-divider` for separators that supplement spacing. Use `--color-control-border` where a visible boundary helps identify a control. Pair visual feedback with the existing text messages.
- Keep line art, finished artwork, photos, app screenshots, drawing swatches, and third-party components in their own color spaces and roles. Apply site colors to surrounding surfaces, framing, copy, and controls.
- For Logo, App Store, short video, and other brand work, use deep berry, blush, and warm paper as reference anchors. Check each composition and its applicable contrast in its own context. Issue #57 owns decisions about reusable marks and brand assets.

## Maintaining the palette

Edit palette values once in `:root`. Assign a semantic token to each CSS use, and reuse an existing role when the purpose and interaction states match. Keep separate roles for the button fill, title highlight, and artwork backdrop so each can be adjusted in context. Add a component-specific color only when an existing role would change another surface unintentionally.

Check ordinary text at 4.5:1, large text at 3:1, and visual cues necessary to identify controls and states at 3:1 against adjacent colors. Review hover, pressed, keyboard, and disabled states against their actual adjacent surfaces. Review mobile and desktop pages with their original artwork. [WCAG 2.2 contrast requirements](https://www.w3.org/TR/WCAG22/#contrast-minimum) · [WCAG 2.2 non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

### Reproduce the website checks

The checks use a temporary local preview with the same HTML and assets for both sides of the color change. They compare the pre-migration stylesheet at `2d4b785` with the current stylesheet. The script checks for fixed colors outside the palette, including named colors inside `color-mix()`, and for distinct navigation states in normal and forced colors. It produces before and after screenshots, an axe and computed-style report, and a temporary palette change that tests propagation and restoration.

Run from the website repository. The packages are installed in a temporary directory. On systems with a different Chrome location, set `CHROME_PATH` to the executable.

```sh
color_review_tools="${TMPDIR:-/tmp}/colorpad-brand-review-tools"
npm install --prefix "$color_review_tools" --no-audit --no-fund \
  playwright-core@1.65.1 axe-core@4.13.0 postcss@8.5.23 css-tree@3.1.0 lighthouse@13.7.0
python3 scripts/check_links.py
NODE_PATH="$color_review_tools/node_modules" node scripts/verify-brand-colors.cjs
NODE_PATH="$color_review_tools/node_modules" \
  LIGHTHOUSE_BIN="$color_review_tools/node_modules/.bin/lighthouse" \
  node scripts/verify-brand-colors.cjs --lighthouse-only
```

The output is under `_site/brand-color-final/` by default. The browser checks exercise the local form interface with simulated verification and feedback responses.
