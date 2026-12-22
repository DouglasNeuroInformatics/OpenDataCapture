import React, { useState } from 'react';

import { Button } from '@douglasneuroinformatics/libui/components';
import type { ButtonProps } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { ClipboardCheckIcon, ClipboardListIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { match } from 'ts-pattern';

import type { LocalizedText } from '../../types';

export type CopyButtonProps = {
  /** Names the button, whose only content is an icon. */
  label?: LocalizedText;
  size?: ButtonProps['size'];
  text: string;
  variant?: ButtonProps['variant'];
};

export const CopyButton: React.FC<CopyButtonProps> = ({
  label = { en: 'Copy to Clipboard', es: 'Copiar al portapapeles', fr: 'Copier dans le presse-papiers' },
  size,
  text,
  variant
}) => {
  const { t } = useTranslation();
  const [state, setState] = useState<'READY' | 'SUCCESS'>('READY');

  return (
    <React.Fragment>
      <Button
        aria-label={t(label)}
        size={size ?? 'icon'}
        type="button"
        variant={variant}
        onClick={() => {
          if (state === 'READY') {
            navigator.clipboard
              .writeText(text)
              .then(() => setState('SUCCESS'))
              .catch(console.error);
          }
        }}
        // Not on blur, when nothing has the focus: a Radix dialog that loses a node then takes the focus itself.
        onFocus={() => {
          setState('READY');
        }}
        onMouseLeave={() => {
          setState('READY');
        }}
      >
        <AnimatePresence mode="popLayout">
          <motion.div
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            key={state}
            transition={{ duration: 0.1 }}
          >
            {match(state)
              .with('READY', () => <ClipboardListIcon />)
              .with('SUCCESS', () => <ClipboardCheckIcon />)
              .exhaustive()}
          </motion.div>
        </AnimatePresence>
      </Button>
      {/* Always rendered, since a screen reader may not announce text that arrives together with its live region. */}
      <span className="sr-only" role="status">
        {state === 'SUCCESS' && t({ en: 'Copied', es: 'Copiado', fr: 'Copié' })}
      </span>
    </React.Fragment>
  );
};
