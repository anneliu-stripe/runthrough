# @stripe-internal/runthrough

Scripted walkthrough player for design prototypes. One install gives you the provider, the transport bar, and the fake cursor. Each prototype brings its own stories.

```bash
npm install @stripe-internal/runthrough
```

Sail is not a published package. The host prototype resolves `@sail/ui` the same way it already does, usually by aliasing it at the local Mint checkout. Icons in this package are drawn locally. React and React Router come from the host.

## Use it

Wrap the app once. `flows` are yours; this package ships none.

```jsx
import { PrototypeRunthroughPlayer } from '@stripe-internal/runthrough';
import { MY_FLOW } from './runthrough/myFlow.js';

export default function App() {
  return (
    <PrototypeRunthroughPlayer flows={[MY_FLOW]}>
      <Routes />
    </PrototypeRunthroughPlayer>
  );
}
```

Open a story with `?runthrough=<scenarioId>`. Add `?runthroughPlay=1` to start it. Mark click targets with `data-runthrough-target="<id>"`.

A flow resolves a scenario id into a scenario. Page stories only need `startPath` and beat `navigateTo` — build them with `prototypeRunthroughBuildPageScenario`. Same-page stories register a controller with `usePrototypeRunthroughController` and apply checkpoints themselves.

```js
import {
  prototypeRunthroughBeat,
  prototypeRunthroughBuildPageScenario,
} from '@stripe-internal/runthrough';

const scenario = prototypeRunthroughBuildPageScenario({
  id: 'welcome',
  title: 'Welcome',
  startPath: '/home',
  beats: [
    prototypeRunthroughBeat('open', 'Open settings', {
      cursorTarget: 'settings-link',
      click: true,
      navigateTo: '/settings',
      stateNote: { title: 'Settings' },
    }),
  ],
});

export const MY_FLOW = {
  id: 'welcome',
  resolveScenario(scenarioKey) {
    return scenarioKey === scenario.id ? scenario : null;
  },
};
```

`autoplayDelayMs` on a scenario waits before `?runthroughPlay=1` starts playback. Set `autoplayDelayStepIndex` when only one restored step needs that wait, for example while a suggestion finishes filling a field.

The bar publishes its height on `--prototype-runthrough-bar-height` (`PROTOTYPE_RUNTHROUGH_BAR_HEIGHT_CSS_VAR`). Reserve that space at the bottom of the page so the timeline does not cover it.

## Sample prompt for an agent to write a runthrough

Replace the brackets. The steps use the same screen names as the list above them.

Screens:

| Screen | Route | What is on it |
| --- | --- | --- |
| `[Home screen]` | `/[home]` | `[Starting screen. A control opens the next screen.]` |
| `[Settings screen]` | `/[settings]` | `[Opened from Home. A control opens the next screen.]` |
| `[Profile screen]` | `/[settings]/[profile]` | `[Opened from Settings. A field stays on this screen.]` |

```text
Add a runthrough for [task] with @stripe-internal/runthrough.

Screens:
1. [Home screen] at /[home]. [What the person sees.]
2. [Settings screen] at /[settings]. [What the person sees.]
3. [Profile screen] at /[settings]/[profile]. [What the person sees.]

Steps:
1. On [Home screen], [open settings]. Press [settings-link]. Go to [Settings screen].
2. On [Settings screen], [choose profile]. Press [profile-link]. Go to [Profile screen].
3. On [Profile screen], [save the name]. Stay on [Profile screen]. The [name field] shows [sample name].
```
