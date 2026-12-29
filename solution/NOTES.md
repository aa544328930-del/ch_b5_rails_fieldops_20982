# FieldOps Portal (`#20982`) Reference Responsive Notes

## Summary of Fixes in `solution/fix.patch`

1. **Responsive Card Stacking without Overflow Clipping (Fixes R1)**
   - Adds `data-label` attributes to table cells in `app/views/inspections/index.html.erb` and transforms `.inspections-table` into stacked border cards under `@media (max-width: 960px)` with `width: 100%; min-width: 0`.
   - Zero `overflow-x: hidden` truncation: every ticket identifier and action link remains visible within `375px` and `768px` viewports (`scrollWidth <= innerWidth`).

2. **Non-Overlapping Collapsible Filter Drawer & >= 44px Touch Targets (Fixes R2)**
   - Replaces `position: absolute` sidebar rules at `<= 960px` with static top-of-flow layout and a collapsible `#filter-toggle-btn`, preventing any bounding-box overlap with `.portal-main` controls.
   - Elevates `.btn`, `.btn-action`, and form controls to `min-height: 46px; min-width: 48px` while keeping all typography `>= 16px`.

3. **URL Query State Persistence Across Partial Updates (Fixes R3)**
   - Updates `app/assets/javascripts/fieldops.js` to call `window.history.pushState` on `#filter-form` submissions and `.page-link` clicks, plus `popstate` synchronization, preserving filter params and pagination across full reloads.

4. **Offline Draft Auto-Save & Recovery (Fixes R4)**
   - Adds `localStorage` (`fieldops_inspection_draft_v1`) persistence, offline/network-failure submit interception (`#offline-draft-banner`), automatic reload field restoration (`#draft-restored-banner`), and automatic draft cleanup upon successful online creation.

## Independent Verification

```bash
node solution/verify_solution.mjs
node verifier/verify_controls.mjs
```
