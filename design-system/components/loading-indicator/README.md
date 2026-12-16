# Loading indicator

An upright Test4Test mark with smooth clockwise arrows for genuine page and section loading. Optional label, description, page or section variant, and paused state. One shared animation loop and a bounded in-memory frame cache reuse work across route changes; the versioned application assets use the existing immutable browser cache. No external media, cookies, or storage are needed.

- Family: feedback
- Lifecycle: stable
- Version: 1.0.0
- Public export: `LoadingIndicator`
- Source: `design-system/components/loading-indicator.tsx`
- Story: `design-system/stories/LoadingIndicator.stories.tsx#LoadingIndicatorContract`
- Control mode: controlled

## Public API

- Sizes: `page`, `section`
- Variants: `page`, `section`
- States: `loading`, `paused`, `reduced-motion`, `long-content`
- Accessible name: The polite, atomic status uses the supplied label or “Loading page…” as its accessible name. The SVG is decorative.

## Accessibility contract

- Use only during a real pending operation; unmount immediately when content or an error is ready
- Page fills the viewport; section preserves surrounding content and navigation
- Omit the label and description to show only the mark during page transitions
- Reduced motion displays a stationary mark and preserves the accessible status and any supplied text
- Paused, offscreen, hidden-tab, and unmounted indicators consume no animation frames
- Forced colors uses CanvasText for the decorative mark
- No focus changes or keyboard interaction; existing progress percentages and button loading states are retained

Minimum interactive target: 44 × 44 px.

## Examples and tests

- `design-system/stories/LoadingIndicator.stories.tsx#LoadingIndicatorContract`
