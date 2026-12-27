import React from 'react';

import { Tooltip } from '@douglasneuroinformatics/libui/components';

export type ActionButtonProps = {
  disabled?: boolean;
  icon: React.ReactNode;
  onClick?: () => void;
  tooltip: string;
};

export const ActionButton = ({ disabled, icon, onClick, tooltip }: ActionButtonProps) => (
  <div className="relative">
    <Tooltip>
      <Tooltip.Trigger
        aria-label={tooltip}
        className="h-9 w-9"
        disabled={disabled}
        size="icon"
        type="button"
        variant="outline"
        onClick={onClick}
      >
        {icon}
      </Tooltip.Trigger>
      <Tooltip.Content side="bottom">
        <p>{tooltip}</p>
      </Tooltip.Content>
    </Tooltip>
  </div>
);
