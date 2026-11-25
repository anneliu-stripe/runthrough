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

## Publish

This package is packed with `@stripe-internal/npm-publish` for Artifactory (`npm.stripe` / the internal registry). The tool requires:

- a scope it accepts (`@stripe-internal` is one)
- `"private": true` in this file (the tool removes it while packing)
- no `publishConfig`

Publishing from a laptop is rejected. Pack a tarball, then send that tarball through [Publishing packages](https://trailhead.corp.stripe.com/docs/frontend/development/publishing-packages) (`go/js-package-publishing`).

```bash
npm install --legacy-peer-deps
npm run npm-publish
```

`npm run npm-publish` builds `dist/` and runs `npm-publish --package-only`. The command prints the tarball path. Hand that tarball to the publishing flow. Consumers then install the version you published:

```bash
npm install @stripe-internal/runthrough
```
