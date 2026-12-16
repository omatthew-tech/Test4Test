# Asynchronous states

Use skeletons only when the loaded geometry is stable. Prefer determinate progress when completion can be measured. Empty, partial, error, permission, offline, and destructive states must be represented explicitly and must not shift the surrounding layout unexpectedly.

- Loading: use `LoadingIndicator` for page transitions, email-link sign-in, and initial section loads without stable content geometry. Use its `page` variant only when the whole page is unavailable; use the default `section` variant within an existing shell. Retain `Skeleton` for predictable card, transcript, and conversation geometry, and `Progress` when a value exists.
- Empty: use `EmptyState` with an outcome-oriented next action.
- Partial: preserve available data and identify what has not loaded.
- Error: use `Alert` or inline validation with a recovery action and retained user input.
- Permission: name the missing browser capability and the exact action required to retry.
- Offline/retry: keep safe local state, describe retry progress, and avoid false completion.
- Destructive: require a named confirmation dialog, trap focus, support Escape, and restore focus.

Toasts supplement visible state but never carry the only copy of an error or required action.

The loading indicator appears only while work is pending, with no artificial minimum display time. Keep pre-rendered blog content and already available data visible. Animation stops for reduced motion, hidden tabs, offscreen indicators, and unmounting. The shared SVG implementation reuses a bounded frame cache during navigation and ships in versioned JavaScript/CSS covered by the existing immutable HTTP cache; it does not download a GIF or video and does not store data in cookies or local storage.
