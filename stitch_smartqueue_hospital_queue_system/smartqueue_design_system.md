---
name: "SmartQueue Healthcare Design System"
description: "Clean, high-contrast healthcare queue management design system built around calm teal, crisp white cards, and accessible Inter typography."
---

## Overview

SmartQueue is a patient-facing and clinical hospital queue management system designed for clarity under stress. Patients checking in at a clinic or hospital need immediate legibility, unmistakable next actions, and calm visual reassurance. The system pairs a trustworthy clinical teal primary with an airy slate-tinted canvas, crisp white cards with 12px rounded corners, and generous Inter typography with high-contrast dark slate ink.

## Colors

The palette anchors on deep clinical teal (`#0F766E`) for primary actions, active navigation states, and live queue highlights. A cool off-white canvas (`#F8FAFC`) separates elevated pure white cards (`#FFFFFF`) framed by soft slate borders (`#CBD5E1`). Dark slate ink (`#0F172A`) ensures effortless scanning from a distance or on mobile screens.

- **Primary (`#0F766E`):** Primary buttons, active navigation indicators, and current queue position highlights.
- **Surfaces:** `#F8FAFC` page canvas with `#FFFFFF` elevated cards and `#F1F5F9` subtle recessed containers for form inputs and secondary metadata.
- **Semantic Status:** Emerald green for checked-in/ready states, warm amber for waiting/upcoming alerts, and clinical crimson for urgent or cancelled notices.

```yaml
colors:
  primary: "#0F766E"
  on-primary: "#FFFFFF"
  primary-hover: "#005C55"
  primary-container: "#C5E6E1"
  on-primary-container: "#00201D"
  secondary: "#466460"
  on-secondary: "#FFFFFF"
  secondary-container: "#E2E8F0"
  on-secondary-container: "#1E293B"
  background: "#F8FAFC"
  on-background: "#0F172A"
  surface: "#F8FAFC"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F1F5F9"
  surface-container: "#E2E8F0"
  on-surface: "#0F172A"
  on-surface-variant: "#475569"
  outline: "#64748B"
  outline-variant: "#CBD5E1"
  success: "#006C4A"
  on-success: "#FFFFFF"
  success-container: "#85F8C4"
  on-success-container: "#002114"
  warning: "#904D00"
  on-warning: "#FFFFFF"
  warning-container: "#FFDCC3"
  on-warning-container: "#2F1500"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#93000A"
```

## Typography

All text uses **Inter** for clean geometric legibility across ticket numbers, patient names, and clinical instructions. Large display numerals use tabular figures (`tabular-nums`) so queue numbers and wait times align cleanly without shifting. Every level above 32px includes a `-mobile` counterpart for responsive scaling.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 56px
    letterSpacing: -1px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  title-lg:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
```

## Layout & Spacing

Desktop views use a centered **Fixed-Max-Width Grid** (`max-w-7xl`, 1280px) with 24px horizontal page margins and a 12-column responsive grid. Mobile views collapse cleanly to a single-column **Fluid Grid** with 16px horizontal margins. All spacing follows a strict 4px/8px rhythm so cards, form controls, and navigation links align cleanly.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on tonal contrast and soft 1px borders (`outline-variant`) rather than heavy drop shadows. White cards (`#FFFFFF`) sit on the `#F8FAFC` canvas with a subtle 1px border and a whisper-light ambient shadow (`0 1px 3px rgba(15, 23, 42, 0.04)`) to separate interactive surfaces without visual noise.

## Shapes

Cards, form containers, and primary buttons use approachable, modern `12px` rounded corners (`rounded` / `rounded-md`). Smaller badges and status pills use `full` pill radii (`9999px`) to distinguish live status indicators from clickable buttons.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and reassuring. Interactive buttons and navigation links respond within 150ms using `ease-out` on color and background changes. Panels or confirmation states enter smoothly over 200ms without distracting bounce or continuous looping animations.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, direct, and reassuring. Avoid technical jargon or alarmist phrasing.
- **Capitalisation:** Sentence case for headings, labels, and button actions; title case for clinic departments and navigation items.
- **Action Labels:** Use clear verb phrases that state the outcome, such as `Check In Now`, `View Queue Status`, or `Update Visit Details`.
- **Placeholder & Domain Data:** Use clear structured placeholders where requested (`[Patient Name]`, `[Doctor Name]`, `[Date]`) alongside realistic clinical queue metrics (ticket codes like `A-104`, estimated wait minutes, and room numbers).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
