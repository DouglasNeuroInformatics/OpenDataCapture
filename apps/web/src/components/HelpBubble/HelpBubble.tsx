import { HoverCard } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CircleHelpIcon } from 'lucide-react';

type HelpBubbleProps = {
  /** What the setting beside this bubble does, and when to reach for it. */
  children: string;
  'data-testid'?: string;
};

/** The question mark beside a setting's label, explaining the setting on hover or focus. */
export const HelpBubble = ({ children, 'data-testid': testId }: HelpBubbleProps) => {
  const { t } = useTranslation();
  return (
    <HoverCard>
      <HoverCard.Trigger asChild>
        <button
          aria-label={t({ en: 'What this does', es: 'Qué hace esto', fr: 'Ce que cela fait' })}
          className="text-muted-foreground hover:text-foreground transition-colors"
          data-testid={testId}
          type="button"
        >
          <CircleHelpIcon className="h-4 w-4" />
        </button>
      </HoverCard.Trigger>
      <HoverCard.Content className="w-72 text-sm">{children}</HoverCard.Content>
    </HoverCard>
  );
};
