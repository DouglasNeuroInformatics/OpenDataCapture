import { useEffect, useMemo, useRef } from 'react';

import { formatByteSize } from '@douglasneuroinformatics/libjs';
import { Heading, Input, Label, Tooltip } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { encodeShareURL } from '@opendatacapture/playground-url';
import { CopyButton } from '@opendatacapture/react-core';
import { CircleHelpIcon } from 'lucide-react';

import { useAppStore } from '@/store';

export type SharePopoverContentProps = {
  isFullscreen: boolean;
  setIsFullscreen: (value: boolean) => void;
};

/**
 * Kept out of `ShareButton` because encoding the link compresses every file, and this component is
 * mounted only while the popover is open.
 */
export const SharePopoverContent = ({ isFullscreen, setIsFullscreen }: SharePopoverContentProps) => {
  const files = useAppStore((store) => store.files);
  const label = useAppStore((store) => store.selectedInstrument.label);
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();

  // Radix would focus the help button, the first control, and so open its tooltip. Without any focus, the
  // keyboard reaches the popover only after the editor, which keeps the Tab key to itself.
  useEffect(() => {
    ref.current!.focus({ preventScroll: true });
  }, []);

  const shareURL = useMemo(
    () => encodeShareURL({ baseURL: window.location.origin, files, fullscreen: isFullscreen, label }),
    [files, isFullscreen, label]
  );
  const size = formatByteSize(shareURL.size);

  return (
    <div className="outline-hidden" ref={ref} tabIndex={-1}>
      <div className="flex flex-col space-y-2 text-center sm:text-left">
        <Heading variant="h5">{t({ en: 'Share Instrument', fr: "Partager l'instrument" })}</Heading>
        <p className="text-muted-foreground text-sm">
          {t({
            en: `Anyone with this link can open a snapshot of the current code in your playground. The total size of the URL-encoded source files for this instrument is ${size}.`,
            fr: `Toute personne disposant de ce lien peut ouvrir un aperçu du code actuel dans votre terrain de jeu. La taille totale des fichiers sources encodés dans l'URL pour cet instrument est de ${size}.`
          })}
        </p>
      </div>
      <div className="flex items-center justify-between gap-4 pt-4">
        <div className="flex items-center gap-1.5">
          <Label className="text-sm font-normal" htmlFor="readonly-fullscreen">
            {t({ en: 'Preview Mode', fr: 'Mode aperçu' })}
          </Label>
          <Tooltip>
            <Tooltip.Trigger
              aria-label={t({ en: 'About Preview Mode', fr: 'À propos du mode aperçu' })}
              className="text-muted-foreground h-5 w-5 cursor-help rounded-full p-0"
              size="icon"
              type="button"
              variant="ghost"
            >
              <CircleHelpIcon className="h-4 w-4" />
            </Tooltip.Trigger>
            <Tooltip.Content className="w-60">
              {t({
                en: 'Anyone with the link opens the instrument fullscreen as a preview they can try, with no editor and no ability to make changes.',
                fr: "Toute personne disposant du lien ouvre l'instrument en plein écran comme un aperçu qu'elle peut essayer, sans éditeur ni possibilité de le modifier."
              })}
            </Tooltip.Content>
          </Tooltip>
        </div>
        <button
          aria-checked={isFullscreen}
          className="focus-visible:ring-ring data-[state=checked]:bg-primary data-[state=unchecked]:bg-input peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50"
          data-state={isFullscreen ? 'checked' : 'unchecked'}
          id="readonly-fullscreen"
          role="switch"
          type="button"
          onClick={() => setIsFullscreen(!isFullscreen)}
        >
          <span
            className="bg-background pointer-events-none block h-4 w-4 rounded-full shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
            data-state={isFullscreen ? 'checked' : 'unchecked'}
          />
        </button>
      </div>
      <div className="flex gap-2 pt-4">
        <Input
          readOnly
          aria-label={t({ en: 'Share Link', fr: 'Lien de partage' })}
          className="h-9"
          id="link"
          value={shareURL.href}
        />
        <CopyButton size="sm" text={shareURL.href} />
      </div>
    </div>
  );
};
