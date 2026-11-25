import { PrototypeRunthroughProvider } from '../../contexts/PrototypeRunthrough.jsx';
import PrototypeRunthroughBar from '../PrototypeRunthroughBar/PrototypeRunthroughBar.jsx';
import PrototypeRunthroughCursor from '../PrototypeRunthroughCursor/PrototypeRunthroughCursor.jsx';

/**
 * Drop-in scripted-demo player. Wraps the app in the runthrough provider and
 * mounts the transport bar plus the fake cursor. Both portal to `document.body`,
 * so this can sit anywhere above the views that register controllers.
 *
 * `flows` are the prototype's own stories. The package ships none of them.
 */
export default function PrototypeRunthroughPlayer({
  children,
  flows = [],
}) {
  return (
    <PrototypeRunthroughProvider flows={flows}>
      {children}
      <PrototypeRunthroughBar />
      <PrototypeRunthroughCursor />
    </PrototypeRunthroughProvider>
  );
}
