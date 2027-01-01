---
name: design-android
description: >
  Builds calm, native Android interfaces in Jetpack Compose and Material Design 3 that follow
  platform tonal elevation, edge-to-edge insets, accessibility defaults, and real UI states
  without web-template AI slop. Use when designing, building, or restyling Android Compose
  screens, app shells, themes, forms, or navigation bars. Not for web apps or iOS.
license: MIT
metadata:
  author: fagerbergj
  author_url: https://github.com/fagerbergj
  repository: https://github.com/fagerbergj/dotagents
  version: "1.0"
---

# Design Android (Material 3 & Jetpack Compose)

A design and implementation guide for native Android apps in Jetpack Compose using Material Design 3. Every visual decision lives in `MaterialTheme` tokens, depth comes from tonal surface roles rather than web shadows or gradients, and every screen handles insets, keyboard scroll, accessibility targets, and empty/loading/error states cleanly across `minSdk` through `targetSdk`.

## When to Use

- Building or redesigning Jetpack Compose screens, navigation shells, or `Theme.kt`.
- Replacing legacy Views/ActionBar chrome or dated Compose migrations with native Material 3.
- Reviewing Android UI code or mockups for platform fit and AI-slop tells.

## When NOT to Use

- Web frontends (use `design-frontend` instead).
- Non-Material custom game canvases or OpenGL/Vulkan viewports.

## Principles

1. **Theme once, reference tokens everywhere.** Define `lightColorScheme`, `darkColorScheme`, `Typography`, and `Shapes` in `ui/theme/Theme.kt` and access colors strictly via `MaterialTheme.colorScheme.*` (with paired `on*` roles) and custom semantic colors via a `CompositionLocal`. Never hardcode `Color(0xFF...)` or `Color.White`/`Color.Black`/`Color.Gray` in screens.
2. **Tonal elevation, never web chrome.** Separate nested surfaces with the M3 surface ladder (`surfaceContainerLowest` → `surfaceContainerHighest`) and `tonalElevation`. Reserve `shadowElevation` for genuinely floating layers over patterned content (FABs, dialogs); never use `Brush.linearGradient`, heavy drop shadows (`>= 8.dp`), or colored 3–4dp left-border stripes on routine cards or buttons.
3. **One top bar per screen.** Use a `NoActionBar` activity theme and let Compose's `Scaffold(topBar = { TopAppBar(...) })` own the single header. Never stack a legacy Views `ActionBar`/`Toolbar` above a Compose `TopAppBar`.
4. **Honest navigation chrome.** Use `NavigationBar` for 3–5 equal compact-width destinations (`NavigationRail` on medium/expanded widths). Every item must have a distinct icon, a concise label, and `selected` bound to live navigation state.
5. **Edge-to-edge and keyboard-safe layouts.** Call `enableEdgeToEdge()` once in the Activity, apply `Scaffold`'s `innerPadding` to root content, and wrap any multi-field form (`>= 3` inputs) or growing list in `verticalScroll` / `LazyColumn` with `imePadding()` so status bars, nav bars, and the soft keyboard never clip controls.
6. **Fluid typography and tabular figures.** Use `MaterialTheme.typography.*` and let text wrap or rows grow — never trap labels inside narrow fixed `Modifier.width(...)` boxes. Apply `.copy(fontFeatureSettings = "tnum")` on live numeric readouts (counters, timers, percentages, prices) so digits never jitter.
7. **Honest states, never `NaN` or dead controls.** Model screen state with sealed Loading / Content / Empty / Error branches. Guard numeric calculations with `isFinite()` before formatting so missing profile or zero-item states display explicit empty/setup UI instead of `NaN`, fake zeros, or dead no-op buttons.
8. **48dp touch targets and semantics by default.** Ensure every interactive element is at least `48.dp × 48.dp` (via Material interactive components, `minimumInteractiveComponentSize()`, or `sizeIn(minWidth = 48.dp, minHeight = 48.dp)`). Provide localized `contentDescription` on every meaningful `Icon`/`Image`, `null` on purely decorative graphics, and merge descendants on clickable rows.

## Procedure

1. [ ] **Define tokens in `ui/theme/Theme.kt`.** Set explicit dark and light `ColorScheme` values (including `surfaceContainer*` and `outlineVariant`), semantic status colors via `CompositionLocal`, full `Typography` (with `"tnum"` on numeric display styles), and a single `Shapes` scale. Keep dynamic wallpaper color opt-in unless explicitly requested so brand/readability palettes stay predictable.
2. [ ] **Verify the shell first.** Confirm the Activity uses a `NoActionBar` theme, calls `enableEdgeToEdge()`, passes `Scaffold` `innerPadding` into every destination, and assigns distinct icons to every `NavigationBarItem`.
3. [ ] **Build screens from M3 primitives.** Use `Card` / `Surface` with `surfaceContainer*`, `TopAppBar`, `ExtendedFloatingActionButton`, `FilterChip` / `SingleChoiceSegmentedButtonRow`, and sticky `Scaffold(bottomBar = ...)` action bars for scrollable forms.
4. [ ] **Cover day-one and failure states.** Verify fresh-install (`clearData`) onboarding/empty states, invalid form inputs, non-finite math guards, and keyboard open/dismiss + in-screen Back navigation.
5. [ ] **Run the validation loop** on both `targetSdk` and `minSdk` emulators or devices.

## Gotchas

- **`Scaffold` `innerPadding` dropped silently clips bars:** never ignore the lambda parameter of `Scaffold { innerPadding -> ... }`.
- **Keyboard hides bottom form buttons:** put the primary submit CTA in `Scaffold(bottomBar = ...)` with `imePadding()` / `navigationBarsPadding()` and scroll the body with `verticalScroll(rememberScrollState())`.
- **`Calendar.MONTH` is 0-indexed:** always unit-test date/month boundaries (especially January) when bridging legacy `Calendar` APIs and `java.time` / Room date keys.
- **In-screen Back buttons while a `TextField` holds focus:** clear focus (`focusManager.clearFocus()`) before invoking navigation so Back works on the first tap.
- **`minSdk` vs `targetSdk` parity:** test both cold-boot rendering and insets on `minSdk` (e.g. API 29) as well as `targetSdk` (e.g. API 36), where edge-to-edge is enforced by default.

## Validation Loop

Repeat until every item passes:

1. Search non-theme screen files (`*.kt`) for hardcoded `Color(0x...)`, `Color.White`, `Color.Black`, `Brush.linearGradient`, and `shadowElevation >= 8.dp`; replace with `MaterialTheme.colorScheme` / `tonalElevation`.
2. Inspect fresh-install (`clearData = true`) screenshots in both dark and light themes on `targetSdk` and `minSdk`: confirm one top bar, distinct bottom-nav icons, zero `NaN` readouts, zero crushed vertical labels, and zero clipped buttons with the keyboard open.
3. Verify every interactive target meets `48.dp`, every meaningful `Icon`/`Image` has a `contentDescription`, and every tapped control performs a real action.
4. Check `logcat *:E` for crashes or unexpected runtime errors across all primary flows.
