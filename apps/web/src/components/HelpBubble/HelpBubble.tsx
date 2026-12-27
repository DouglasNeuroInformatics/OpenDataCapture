import { useState } from 'react';

import { Tooltip } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CircleHelpIcon } from 'lucide-react';

type HelpBubbleProps = {
  /** What the setting beside this bubble does, and when to reach for it. */
  children: string;
  'data-testid'?: string;
};

/** The question mark beside a setting's label, explaining the setting on hover, focus or a click. */
export const HelpBubble = ({ children, 'data-testid': testId }: HelpBubbleProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useTranslation();
  return (
    <Tooltip open={isOpen} onOpenChange={setIsOpen}>
      <Tooltip.Trigger
        aria-label={t({ en: 'What this does', es: 'Qué hace esto', fr: 'Ce que cela fait' })}
        className="text-muted-foreground h-5 w-5 rounded-full p-0 dark:focus-visible:ring-slate-400"
        data-testid={testId}
        size="icon"
        type="button"
        variant="ghost"
        onClick={(event) => {
          // A Radix tooltip closes when its trigger is pressed, which here would hide what was asked for.
          event.preventDefault();
          setIsOpen(true);
        }}
      >
        <CircleHelpIcon className="h-4 w-4" />
      </Tooltip.Trigger>
      <Tooltip.Content className="max-w-xs text-xs leading-relaxed">{children}</Tooltip.Content>
    </Tooltip>
  );
};
