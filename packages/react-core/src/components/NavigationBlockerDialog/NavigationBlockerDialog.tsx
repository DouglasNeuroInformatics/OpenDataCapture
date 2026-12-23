import React, { memo, useRef } from 'react';

import { Button, Dialog } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useOpenOutsideFullscreen } from '../../hooks/useOpenOutsideFullscreen';

export type NavigationBlockerDialogProps = {
  message: string;
  onCancel?: () => void;
  onConfirm?: () => void;
  open: boolean;
};

// eslint-disable-next-line react/function-component-definition -- the named function passed to memo gives the component its display name
export const NavigationBlockerDialog = memo<NavigationBlockerDialogProps>(function NavigationBlockerDialog({
  message,
  onCancel,
  onConfirm,
  open: isRequested
}) {
  const { t } = useTranslation();
  const noButtonRef = useRef<HTMLButtonElement>(null);
  const isStayingRef = useRef(false);
  const { onCloseAutoFocus, ...dialogFocus } = useDialogFocus({ initialFocusRef: noButtonRef });
  const isOpen = useOpenOutsideFullscreen(isRequested);

  const handleCancel = () => {
    isStayingRef.current = true;
    onCancel?.();
  };

  const handleConfirm = () => {
    isStayingRef.current = false;
    onConfirm?.();
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleCancel}>
      <Dialog.Content
        data-testid="blocker-dialog"
        {...dialogFocus}
        onCloseAutoFocus={(event) => {
          // The page the user leaves for may have focused a field of its own, which must keep the focus.
          if (isStayingRef.current) {
            onCloseAutoFocus(event);
          }
        }}
      >
        <Dialog.Header>
          <Dialog.Title className="flex items-center gap-2">
            {t({ en: 'Warning', es: 'Advertencia', fr: 'Avertissement' })}
          </Dialog.Title>
          <Dialog.Description>{message}</Dialog.Description>
        </Dialog.Header>
        <Dialog.Footer>
          <Button className="min-w-16" type="button" variant="outline" onClick={handleConfirm}>
            {t('libui.yes')}
          </Button>
          <Button className="min-w-16" ref={noButtonRef} type="button" variant="primary" onClick={handleCancel}>
            {t('libui.no')}
          </Button>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog>
  );
});

export type NavigationBlockerProps = {
  active: boolean;
  message: string;
};

export type NavigationBlockerComponent = React.ComponentType<NavigationBlockerProps>;
