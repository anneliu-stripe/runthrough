---
name: write-runthrough
description: >-
  Write a scripted prototype walkthrough with @stripe-internal/runthrough:
  flows, beats, click targets, steps, and checkpoints. Use when the user asks
  for a runthrough, walkthrough, demo script, or a sample walkthrough prompt
  tied to screens.
---

# Write a runthrough

Use `@stripe-internal/runthrough`. Do not build another player, timeline, or cursor.

Read the screens and routes in the host app first. Follow the task in the order a person would do it, and only press controls that exist in the code.

## Prompt shape

A walkthrough prompt lists sample screens, then steps that name those screens. The README in this package is the placeholder example. Keep the same names in both lists: a step that says `[Settings screen]` is the screen row `[Settings screen]`.

When turning a prompt into code, one screen is one `stateNote.title`. Repeat that title on later beats that stay on the same screen. A step that changes screens sets `navigateTo` to that screen's pathname.

## Implement

Wrap the app once in `PrototypeRunthroughPlayer` and pass the flow.

Build the story with `prototypeRunthroughBuildPageScenario` and `prototypeRunthroughBeat`. `resolveScenario` returns that scenario only when the key matches `scenario.id`.

Mark every control the cursor presses with `data-runthrough-target="<id>"`. That id is the beat's `cursorTarget`. Do not name a target that is not on screen for that beat.

For each beat:

- `label` is the action, in the product's words
- `click: true` when the beat presses that control
- `navigateTo` only when that press changes the route, and only to a pathname this app already uses
- `stateNote.title` is the screen name. `stateNote.description` is one sentence about that screen
- `thinking` is the user-thoughts line: first person, one sentence, about why this beat happens

If a beat changes view state without changing the route, register `usePrototypeRunthroughController` and restore that state in `applyCheckpoint`. Do not fake it with timeouts.

## Check

Open `?runthrough=<scenarioId>&runthroughPlay=1`. Every beat lands on the control it names, and every step stays on the screen it names.
