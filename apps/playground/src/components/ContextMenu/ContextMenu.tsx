import { Root, Trigger } from '@radix-ui/react-context-menu';
import type { ContextMenuProps } from '@radix-ui/react-context-menu';

import { ContextMenuContent } from './ContextMenuContent';
import { ContextMenuItem } from './ContextMenuItem';

/**
 * Never modal. A modal menu sets `pointer-events: none` on the body while it is open, and libui's
 * dialogs, which resolve to another version of Radix's dismissable layer, save that as the page's own
 * value when an item opens one. Closing the dialog then puts it back, and nothing can be clicked
 * until a reload.
 */
const ContextMenuRoot = (props: Omit<ContextMenuProps, 'modal'>) => <Root {...props} modal={false} />;

export const ContextMenu = Object.assign(ContextMenuRoot, {
  Content: ContextMenuContent,
  Item: ContextMenuItem,
  Trigger
});
