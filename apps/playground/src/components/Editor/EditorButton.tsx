import React from 'react';

import { Tooltip } from '@douglasneuroinformatics/libui/components';

export type EditorButtonProps = {
  icon: React.ReactNode;
  onClick: () => void;
  ref?: React.Ref<HTMLButtonElement>;
  tip: string;
};

export const EditorButton = ({ icon, onClick, ref, tip }: EditorButtonProps) => (
  <Tooltip delayDuration={700}>
    <Tooltip.Trigger
      aria-label={tip}
      className="text-muted-foreground h-8 w-8 rounded-none"
      ref={ref}
      size="icon"
      type="button"
      variant="ghost"
      onClick={onClick}
    >
      {icon}
    </Tooltip.Trigger>
    <Tooltip.Content side="right">
      <p>{tip}</p>
    </Tooltip.Content>
  </Tooltip>
);
