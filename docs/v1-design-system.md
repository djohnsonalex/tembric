# V1 Design System

## Purpose

This document defines a basic V1 design system for the prompt system of record and execution runtime described in the founder memo and implementation spec.

The design direction for V1 is:

**Calm Devtool**

The product should feel:

- trustworthy
- local-first
- builder-oriented
- focused
- lightweight
- more like a clean developer tool than an AI playground
- more like a prompt release tool than an enterprise control plane

It should not feel:

- flashy
- overly futuristic
- consumer-social
- research-lab chaotic
- dark, intimidating, or infra-heavy by default

---

## Product UI principles

### 1. Calm over hype

The interface should communicate that prompts are durable product assets, not disposable experiments.

### 2. Speed over decoration

The studio should feel fast and legible. The design should support quick scanning, editing, testing, and publishing.

### 3. App-builder first

The UI should be understandable to solo founders, PMs, designers, and semi-technical builders, not just infrastructure engineers.

### 4. Obvious to use

The core workflow should feel self-explanatory: record a prompt, test it locally, promote a release, and execute it from an app without hunting through dense UI or learning product-specific jargon.

### 5. Local trust

The product should visually reinforce the idea that the user is working with local files, real versions, and a stable runtime they control.

### 6. Operational clarity

Published state, provider state, endpoint state, runtime health, and deploy state should always be easy to identify.

The interface should make the release/runtime loop legible: what version is saved, what version is published locally, what bundle is deployed remotely, and what endpoint an app should call.

---

## Visual direction

### Summary

Use a restrained, high-clarity visual system built from:

- soft warm neutrals
- strong typography contrast
- subtle borders
- minimal shadows
- one primary accent color
- status colors used sparingly and consistently

The overall feel should be:

- precise
- calm
- modern
- slightly opinionated
- not sterile

### Core references

These are reference directions, not templates to copy:

- Linear for density, hierarchy, and focus
- Vercel for operational clarity
- developer editors and local tools for practical layouts

---

## Color system

### Base palette

Primary background and surface colors should feel slightly warm rather than stark blue-gray.

#### Neutrals

- `bg.app`: `#F7F7F3`
- `bg.subtle`: `#F1F0EA`
- `bg.surface`: `#FFFFFF`
- `bg.surface-hover`: `#FAFAF8`
- `border.soft`: `#E7E4DA`
- `border.default`: `#D9D7CF`
- `border.strong`: `#C9C5BB`
- `text.primary`: `#171717`
- `text.secondary`: `#4E4B44`
- `text.tertiary`: `#6A665D`
- `text.inverse`: `#FFFFFF`

#### Primary accent

Default accent should be a disciplined blue:

- `accent.primary`: `#1F6FEB`
- `accent.primary-hover`: `#1557C8`
- `accent.primary-soft`: `#EAF2FF`
- `accent.primary-border`: `#B8D1FF`

An alternative accent for later exploration could be teal, but V1 should use one accent system only.

#### Status colors

- `status.success`: `#1F8F5F`
- `status.success-soft`: `#EAF7F0`
- `status.warning`: `#B7791F`
- `status.warning-soft`: `#FFF5E6`
- `status.danger`: `#C2413B`
- `status.danger-soft`: `#FDEDEC`
- `status.info`: `#2B6CB0`
- `status.info-soft`: `#EBF4FF`

### Usage rules

- Accent color is for primary actions, focus states, links, and selected states.
- Status colors are for meaning, not decoration.
- Most surfaces should remain neutral.
- Avoid large saturated color fills unless the surface communicates a specific state.

---

## Typography

### Type families

Use a clean, credible sans-serif with a practical monospace pairing.

- UI sans: `IBM Plex Sans`, fallback `Geist`, fallback system sans
- Monospace: `IBM Plex Mono`, fallback `JetBrains Mono`, fallback monospace

### Tone

Typography should carry much of the product’s personality:

- slightly technical
- highly readable
- not playful
- not luxury-editorial
- not generic startup marketing

### Suggested scale

- Display / screen title: `28/34`, weight `600`
- Section title: `20/26`, weight `600`
- Card title: `16/22`, weight `600`
- Body: `14/20`, weight `400`
- Secondary UI text: `13/18`, weight `400`
- Label / caption: `12/16`, weight `500`
- Mono body: `13/18`, weight `400`

### Type rules

- Keep body copy compact and direct.
- Favor sentence case over all caps.
- Use monospace for endpoints, versions, slugs, file paths, variables, and payloads.
- Reserve larger type for page-level anchors, not for decoration.

---

## Spacing and sizing

### Base spacing scale

Use a simple 4px-derived scale:

- `4`
- `8`
- `12`
- `16`
- `20`
- `24`
- `32`
- `40`
- `48`

### Layout density

The product should feel efficient, not airy. Spacing should support concentration.

- Form row gap: `12-16`
- Card padding: `16-20`
- Page section gap: `24-32`
- Sidebar item height: `32-36`
- Toolbar height: `44`
- Input height: `36-40`
- Button height: `32`, `36`, `40`

---

## Shape, border, and shadow

### Radius

- Small controls: `6`
- Inputs and buttons: `8`
- Cards and panels: `10`
- Modal/dialog: `12`

Avoid overly rounded shapes. The product should feel precise.

### Borders

Borders are a major part of the visual system.

- Default border: `1px solid #D9D7CF`
- Strong border: `1px solid #C9C5BB`
- Focus ring: `0 0 0 3px rgba(31, 111, 235, 0.18)`

### Shadows

Shadows should be subtle and infrequent.

- Resting cards: minimal or none
- Floating panels: very soft shadow
- Dialogs: one restrained elevation level

The UI should rely more on layering and borders than on heavy blur.

---

## Iconography

Use a simple line icon set with consistent stroke width.

Recommended style:

- 16px and 18px sizes by default
- minimal detail
- square-ish geometry
- no playful illustration style

Icons are functional aids, not decorative flourishes.

Likely categories:

- prompt
- version
- publish
- rollback
- playground
- endpoint
- provider
- deploy
- settings
- health
- copy
- warning

---

## Component principles

### Buttons

Button styles should be minimal and unambiguous.

#### Primary button

Use for:

- Save version
- Publish
- Deploy
- Run in playground

Style:

- blue fill
- white text
- medium emphasis

#### Secondary button

Use for standard actions:

- New prompt
- Duplicate
- Open project
- Add variable

Style:

- white or subtle neutral background
- bordered
- dark text

#### Ghost button

Use for low-emphasis actions in toolbars and rows.

#### Destructive button

Use only for actions with meaningful consequence.

### Inputs

Inputs should be quiet and highly legible.

Rules:

- always bordered
- white background on neutral page
- strong placeholder restraint
- clear focus ring

### Selects and provider/model pickers

Provider and model controls should feel operational, not fancy.

Use:

- provider badge
- model name in mono or semi-mono style
- compact helper text only when necessary

### Textareas and prompt editors

Prompt fields are a core product surface.

They should support:

- long-form editing
- mono or dual-mode mono/sans display
- comfortable line-height
- obvious separation of system prompt and user template

Recommended:

- system prompt in one editor block
- user template in a second editor block
- variable tokens visually detectable but not overly stylized

### Cards and panels

Cards should organize the page without turning the UI into a dashboard grid.

Use cards for:

- runtime status
- published version summary
- provider configuration
- deploy target info
- output preview

### Tabs

Tabs should be compact and practical.

Likely major tabs:

- `Editor`
- `Playground`
- `Versions`
- `Runtime`
- `Deploy`

### Tables and lists

Lists are likely more important than tables in V1.

The prompt list should emphasize:

- name
- slug
- published version
- provider/model
- last updated

Selected rows should use subtle accent background rather than heavy fills.

### Badges and chips

Use badges for:

- `Published`
- `Draft`
- `Local`
- `Remote`
- `Healthy`
- `Missing key`
- provider name

Badge rules:

- compact
- low height
- high clarity
- not too many colors at once

### Toasts and inline notices

Feedback should feel calm and direct.

Examples:

- `Saved version v3`
- `Published summarize-feedback@v2`
- `Deploy failed: invalid deploy token`

Avoid chatty or celebratory language.

---

## Layout system

## Application shell

V1 should use a practical 3-region shell:

### 1. Left sidebar

Purpose:

- project switcher
- prompt list
- primary navigation

Characteristics:

- fixed width
- neutral background
- compact rows
- strong active state

### 2. Main workspace

Purpose:

- prompt editing
- versioning
- playground
- runtime details

Characteristics:

- largest area
- page title and toolbar at top
- content split into sections or tabs

### 3. Context rail

Purpose:

- publish state
- version metadata
- local runtime health
- provider/model summary
- endpoint snippets

Characteristics:

- optional on smaller screens
- always useful, not decorative

### Desktop behavior

For desktop, default to:

- left sidebar always visible
- main editor centered with practical width
- right rail visible on editor and runtime screens

### Mobile and narrow widths

V1 is primarily a desktop-local tool, but the web UI should still function on smaller screens.

On narrow viewports:

- collapse right rail below main content
- allow sidebar to become a drawer
- preserve editor usability before preserving multi-column layout

---

## Core screen patterns

### 1. Project home

Purpose:

- orient user quickly
- show local project state
- surface prompts
- show runtime health

Should include:

- project name
- local path
- prompt count
- local runtime status
- quick actions
- prompt list

Tone:

- operational
- uncluttered

### 2. Prompt editor

This is the most important V1 screen.

Suggested structure:

- top header with prompt name, slug, published badge
- tab row or segmented navigation
- main left column for editing prompt content
- right rail for version details and publish state

Editor sections:

- metadata
- system prompt
- user template
- variables schema
- model configuration
- output schema optional

Primary action cluster:

- `Save as new version`
- `Publish`
- `Run in playground`

### 3. Playground

Purpose:

- validate prompt behavior quickly
- support real runtime-backed testing

Structure:

- variable input panel
- run button
- provider/model execution summary
- output panel
- usage and latency summary

The output panel should feel like a result viewer, not a chat transcript.

### 4. Versions view

Purpose:

- inspect immutable versions
- compare version numbers
- identify published version
- roll back safely

Structure:

- version list
- publish badge
- creation metadata
- compare or inspect panel

### 5. Runtime / deploy view

Purpose:

- reinforce the stable endpoint model
- make local vs deployed runtime legible

Should include:

- local runtime URL
- remote runtime URL
- health state
- deploy target
- deploy token state
- last deployed timestamp
- copy-paste endpoint snippets

---

## Data visualization and code surfaces

V1 is not a dashboard product, so avoid charts unless necessary.

Important structured surfaces include:

- JSON payloads
- response objects
- endpoint snippets
- schemas
- file paths

These should use:

- mono text
- subtle bordered blocks
- restrained syntax color if any
- copy button where useful

---

## Motion

Motion should be purposeful and sparse.

Allowed:

- fast hover transitions
- panel appearance transitions
- subtle state fade on save/publish
- tab and drawer transitions

Avoid:

- bouncing
- dramatic spring effects
- decorative animation loops

Recommended motion profile:

- duration `120-180ms`
- easing smooth and restrained

---

## Interaction language

Copy should reflect the product’s positioning.

### Good tone

- direct
- confident
- low ceremony
- builder-friendly

### Preferred language

- `Prompt`
- `Version`
- `Published`
- `Run locally`
- `Deploy runtime`
- `Copy endpoint`
- `Missing provider key`
- `Open project folder`

### Avoid

- overly magical AI language
- infra jargon when a simpler label exists
- enterprise workflow vocabulary

For example, prefer:

- `Deploy runtime`

instead of:

- `Promote artifact to production environment`

---

## Accessibility

V1 should aim for straightforward accessibility from the start.

Requirements:

- sufficient text contrast
- visible keyboard focus
- keyboard-reachable actions
- meaningful status labels, not color only
- input labels always visible
- touch targets reasonable even if desktop-first

Do not rely on muted gray text for essential information.

---

## Suggested Tailwind token mapping

If implemented in Tailwind, map the design system into semantic tokens rather than raw colors everywhere.

Suggested semantic groups:

- `bg-app`
- `bg-surface`
- `bg-subtle`
- `border-default`
- `border-strong`
- `text-primary`
- `text-secondary`
- `text-tertiary`
- `accent-primary`
- `accent-primary-soft`
- `success`
- `warning`
- `danger`

This will keep the studio coherent as it grows.

---

## V1 component inventory

The first implementation should likely define and reuse these primitives:

1. App shell
2. Sidebar nav item
3. Page header
4. Button
5. Input
6. Textarea / prompt editor block
7. Select
8. Badge
9. Card / panel
10. Tabs
11. Key-value metadata row
12. Code block / endpoint block
13. Empty state
14. Inline notice
15. Toast
16. Modal / confirmation dialog

---

## Example screen comps

These are not full mockups, but rough compositions to guide implementation.

### Comp A: Project home

Top bar:

- project name
- local path
- `Open folder`
- `Start runtime`

Body:

- left: prompt list
- center: selected prompt summary or empty state
- right: runtime health, published count, endpoint snippet

### Comp B: Prompt editor

Header:

- prompt name
- slug
- `Published v2` badge
- actions on right

Main content:

- metadata card
- system prompt editor
- user template editor
- variables schema editor
- model config row

Right rail:

- current published version
- version history summary
- local runtime status
- endpoint example

### Comp C: Playground

Top:

- prompt title
- version selector
- `Run` button

Body:

- left panel for variables
- right panel for output

Footer summary:

- provider
- model
- input tokens
- output tokens
- latency

---

## Implementation guidance

For V1, bias toward:

- one light theme only
- one accent color only
- one button hierarchy system
- one compact shell pattern
- one clear status pattern

Avoid trying to solve:

- theme personalization
- dark mode
- highly animated interactions
- deep visual branding layers
- large component variation matrices

The first goal is coherence and usability, not expressiveness for its own sake.

---

## Bottom line

The V1 design system should make the product feel like:

**a clean, trustworthy local tool for managing prompts as real app infrastructure**

It should support the core workflow from the spec:

- author locally
- test through a real endpoint
- publish clearly
- deploy simply

The visual system should stay restrained enough that the product feels dependable, while still polished enough that solo builders enjoy using it every day.
