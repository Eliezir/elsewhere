# beUI components

These components come from [Saurabh’s beUI registry](https://beui.dev/).
The registry entries are `animated-sidebar`, `button-base`, `input`, `tabs`
and `popover-morph`. Shared helpers live in `../../lib`.

The desktop build uses Done. theme variables and the existing Motion runtime.
The local copies omit optional sound effects and adapt imports and types to
the workspace. Preserve those changes when refreshing the registry sources.

Local motion changes: `tabs` panels only fade (no vertical slide), and
`animated-sidebar` toggles instantly when the keyboard shortcut is used.
