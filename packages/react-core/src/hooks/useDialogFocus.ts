import { useRef } from 'react';
import type React from 'react';

type UseDialogFocusOptions = {
  /** Takes focus when the dialog opens. By default the dialog itself does, so that it is announced with no button armed. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
};

/**
 * Moves focus into a dialog when it opens and back to where it was when it closes. Spread the result onto
 * `Dialog.Content`. Radix returns focus only to a `Dialog.Trigger`, which a dialog opened by the application lacks.
 */
export const useDialogFocus = ({ initialFocusRef }: UseDialogFocusOptions = {}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement>(null);

  const recordOpener = (target: EventTarget | null) => {
    openerRef.current = target instanceof HTMLElement && target !== document.body ? target : null;
  };

  return {
    // A dialog opened from a menu outlives the menu item that had focus. The menu, once closed, focuses its own button,
    // and Radix keeps the focus in the dialog instead, so this is where that button becomes known.
    onBlur: ({ relatedTarget }: React.FocusEvent) => {
      if (!openerRef.current?.isConnected && !contentRef.current?.contains(relatedTarget)) {
        recordOpener(relatedTarget);
      }
    },
    onCloseAutoFocus: (event: Event) => {
      if (openerRef.current?.isConnected) {
        event.preventDefault();
        openerRef.current.focus();
      }
    },
    onOpenAutoFocus: (event: Event) => {
      recordOpener(document.activeElement);
      event.preventDefault();
      (initialFocusRef ?? contentRef).current?.focus();
    },
    ref: contentRef
  };
};
