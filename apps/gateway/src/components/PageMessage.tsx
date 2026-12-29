import React from 'react';

import { Heading } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { LocalizedText } from '@opendatacapture/react-core';

type PageMessageProps = {
  'data-testid': string;
  heading: LocalizedText;
  message: LocalizedText;
  /** Set where the message takes the place of something else, so that a screen reader announces it. */
  role?: 'alert';
};

/** Fills the page with one message, where there is no instrument to show. */
const PageMessage: React.FC<PageMessageProps> = ({ heading, message, ...props }) => {
  const { t } = useTranslation();

  return (
    <div className="flex grow flex-col items-center justify-center gap-4 text-center" {...props}>
      <Heading variant="h2">{t(heading)}</Heading>
      <p className="text-muted-foreground max-w-prose">{t(message)}</p>
    </div>
  );
};

export type { PageMessageProps };

export default PageMessage;
