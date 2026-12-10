# Bill print layout calibration

**State: owner-approved visual baseline captured.** The owner approved the draft on 2026-12-09. `tests/visual/m6-print-baseline.png` records the approved A4 render; `docs/reference/overlay.png` compares it with `docs/reference/parigh-bill.jpg` at 50% opacity. The reference is a phone photo of a folded sheet: its perspective narrows the far edge, the upper portion is covered by another page, and it has no ruler or flat scan. The page-corner transform and dimensions remain estimated and cannot certify physical alignment.

## Page and geometry

| Element | Draft geometry | Basis |
| --- | ---: | --- |
| Sheet | A4 portrait, 210 × 297 mm | Specification |
| Print margins | 5 mm top, 17 mm sides, 7 mm bottom | Accommodates the visible centered form and receipt |
| Prescription copy | 158 × 72 mm | Approximate width/height from the upper boxed copy |
| Extended prescription copy | 158 × 87 mm when name/frame/lens text exceeds normal row limits | Max-length text wraps without shrinking; divider margins contract to preserve the lower section's page position |
| Prescription grid | 9 mm row-label column; remaining width split into six equal columns | Visible DIST./NEAR labels and Right/Left SPH/CYL/AXIS columns |
| Cut divider | 176 mm wide; 11.5 mm above and 10 mm below | Adjusted from the photo overlay to align divider and lower-copy start |
| Customer receipt | 176 × 188 mm normally; 190 mm for max-length footer content | Approximate lower receipt footprint; the long-footer variant reserves signature space |
| Receipt columns | Flexible particulars column + 37 mm amount column | Approximate split in the photographed table |
| Receipt header/table | 54 mm / 80 mm high | Adjusted from the overlay; photo indicates a taller receipt header and item area |
| Borders | 0.5–1 pt black | Approximate line weight in the photo |
| Type | 9.5 pt body, 11–16 pt emphasis | Draft hierarchy chosen to remain readable on paper |

The page uses CSS Grid and only physical page units (mm/pt) for print geometry. The list of lens options and selected lens are rendered from the bill's saved shop snapshot; totals, advance, and balance come from the bill record. Print color is black and white.

Prescription SPH/CYL values retain their 0.25-step precision, and AXIS now supports up to two decimal places. The prescription grid displays fractional axis values from the same saved bill data. Rows expand only when text exceeds the normal field lengths; fonts are never reduced to fit. The maximum-length version was checked in the Playwright print test.

## Fonts

Noto Sans and Noto Sans Devanagari regular and bold fonts are bundled under `public/fonts` with their OFL license notice and loaded through local `@font-face` rules. The print component waits for `document.fonts.ready` before marking `data-print-ready` or invoking auto-print.

## Calibration and approval still needed

1. For exact physical calibration, compare a flat, straight-on A4 scan or print; the current photo cannot resolve exact page edges or line positions.
2. Any physical geometry refinements should preserve the owner-approved baseline and be re-approved before replacing it.

`docs/reference/m6-print-draft.png` and `.pdf` are real renders of an active saved test bill through the app print route, including right AXIS 90.50 and left AXIS 85.25. The baseline was captured after owner approval. The overlay uses estimated photo corners and remains a visual comparison, not a claim of ruler-verified physical calibration.

For M7, `tests/visual/m7-max-length.png` and `tests/visual/m7-devanagari.png` show the maximum-length and Devanagari rendering cases. The PDF endpoint's one-page test checks that long data stays within the print section bounds.
