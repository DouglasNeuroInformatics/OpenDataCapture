import { useState } from 'react';

import { Popover, Tooltip } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { Share2Icon } from 'lucide-react';

import { SharePopoverContent } from './SharePopoverContent';

export const ShareButton = () => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);
  const { t } = useTranslation();
  const tooltip = t({ en: 'Share', fr: 'Partager' });

  return (
    <Tooltip
      open={isTooltipOpen}
      onOpenChange={(open) => {
        if (!isPopoverOpen) {
          setIsTooltipOpen(open);
        }
      }}
    >
      <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
        <Popover.Trigger asChild>
          <Tooltip.Trigger aria-label={tooltip} className="h-9 w-9" size="icon" variant="outline">
            <Share2Icon />
          </Tooltip.Trigger>
        </Popover.Trigger>
        <Popover.Content align="end" autofocus={false} className="w-130 p-4">
          <SharePopoverContent isFullscreen={isFullscreen} setIsFullscreen={setIsFullscreen} />
        </Popover.Content>
      </Popover>
      <Tooltip.Content side="bottom">
        <p>{tooltip}</p>
      </Tooltip.Content>
    </Tooltip>
  );
};
