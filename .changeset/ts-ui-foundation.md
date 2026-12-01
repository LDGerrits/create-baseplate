---
"create-baseplate": minor
---

A TypeScript game starts with a small design system in `src/platform/ui/client/`, for React and for Vide: `theme.ts` (colours, fonts, text sizes, corners), `Text`, `Panel` and a `Button` with a primary and a secondary look that springs on hover and press, each with its story, and sizes in rem that follow the screen, so the same screen fits a phone and a monitor (`useRem`, and `remFor` with its spec). React games also get an `ErrorBoundary` that keeps a failing screen from taking the rest of the UI down, and React's development checks turned on in Studio only.
