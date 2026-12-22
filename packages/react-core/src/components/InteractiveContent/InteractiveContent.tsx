import React, { useCallback, useEffect, useRef, useState } from 'react';

import { Button, Dialog, DropdownMenu, Separator } from '@douglasneuroinformatics/libui/components';
import { useNotificationsStore, useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Theme } from '@douglasneuroinformatics/libui/hooks';
import type {
  AnyUnilingualInteractiveInstrument,
  InstrumentKind,
  Language,
  RuntimeNotification
} from '@opendatacapture/runtime-core';
import { $InstrumentAuthoringLanguage, $Json } from '@opendatacapture/schemas/core';
import type { Language as InterfaceLanguage, Json } from '@opendatacapture/schemas/core';
import { ChevronRightIcon, FullscreenIcon, LanguagesIcon, ZoomInIcon, ZoomOutIcon } from 'lucide-react';
import type { Promisable } from 'type-fest';

import { useDialogFocus } from '../../hooks/useDialogFocus';
import { useOpenOutsideFullscreen } from '../../hooks/useOpenOutsideFullscreen';
import { LANGUAGE_LABELS } from '../../utils/language';
import { ContentPlaceholder } from '../InstrumentRenderer/ContentPlaceholder';

import type { StaticAssetsError } from '../../types';

const JSON_VALUE_TAGS = ['Array', 'Boolean', 'Null', 'Number', 'Object', 'String', 'Undefined'];

/**
 * A `JSON.stringify` replacer that throws on what JSON would otherwise lose without an error: a `Set`
 * becomes `{}` and a function is dropped. The type is read from the value's tag because an object made
 * in the instrument's iframe is not an `instanceof` any class of this window.
 */
function refuseLossyValue(key: string, value: unknown) {
  const tag = Object.prototype.toString.call(value).slice('[object '.length, -1);
  if (!JSON_VALUE_TAGS.includes(tag)) {
    throw new TypeError(`Cannot represent the ${tag} at key '${key}' as JSON`);
  }
  return value;
}

// eslint-disable-next-line react/function-component-definition -- the named function passed to memo gives the component its display name
const _InteractiveContent = React.memo<InteractiveContentProps>(function _InteractiveContent({
  bundle,
  instrument,
  language,
  onChangeLanguage,
  onLockLanguage,
  onSubmit,
  skipLanguageSelect
}) {
  const { defaultFullscreen, enableLanguageLock, enableLanguageSelect, enableLanguageToggle } = instrument.content;
  const { supportedLanguages } = instrument;
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { resolvedLanguage, t } = useTranslation();
  const [_, updateTheme] = useTheme();
  const [scale, setScale] = useState(100);
  const [selectedLanguage, setSelectedLanguage] = useState(
    !enableLanguageSelect || skipLanguageSelect || supportedLanguages.length <= 1 ? language : null
  );
  const [isLockDialogRequested, setIsLockDialogRequested] = useState(false);
  const [hasFailedToLoad, setHasFailedToLoad] = useState(false);
  const iFrameRef = useRef<HTMLIFrameElement>(null);
  const lockDialogButtonRef = useRef<HTMLButtonElement>(null);
  const lockDialogFocus = useDialogFocus({ initialFocusRef: lockDialogButtonRef });
  const isLockDialogOpen = useOpenOutsideFullscreen(isLockDialogRequested);

  const hasSelectedLanguage = selectedLanguage !== null;
  const isLocked = Boolean(enableLanguageLock) && hasSelectedLanguage;

  // A fullscreened iframe does not receive keyboard focus: the browser leaves focus wherever it
  // was in this document, so an instrument that listens for key presses on its own document stays
  // unresponsive until the participant clicks inside the frame. Focusing the frame moves focus into
  // the document the instrument runs in, which is where its key listeners are. The frame is also
  // focused once it loads, since a key-only instrument that never goes fullscreen has the same
  // problem; preventScroll keeps that from moving the page behind it.
  const handleFocusIFrame = useCallback(() => {
    // An open dialog hides the page behind it from assistive technology, and keeps the focus until it closes.
    if (iFrameRef.current?.closest('[aria-hidden="true"]')) {
      return;
    }
    iFrameRef.current?.focus({ preventScroll: true });
    iFrameRef.current?.contentWindow?.focus();
  }, []);

  // The payload crosses from an instrument bundle running in the iframe, so it is parsed rather
  // than trusted — an instrument may only ask for a language instruments can be authored in.
  const handleChangeLanguageEvent = useCallback(
    (event: CustomEvent<InterfaceLanguage>) => {
      const requested = $InstrumentAuthoringLanguage.safeParse(event.detail);
      if (!requested.success) {
        addNotification({
          message: t({
            en: `This instrument requested an unsupported language: ${event.detail}.`,
            es: `Este instrumento solicitó un idioma no admitido: ${event.detail}.`,
            fr: `Cet instrument a demandé une langue non prise en charge : ${event.detail}.`
          }),
          type: 'error'
        });
        return;
      }
      if (isLocked) {
        setIsLockDialogRequested(true);
        return;
      }
      onChangeLanguage(requested.data);
    },
    [addNotification, isLocked, onChangeLanguage, t]
  );

  const handleChangeThemeEvent = useCallback(
    (event: CustomEvent<Theme>) => {
      if (event.detail === 'dark' || event.detail === 'light') {
        updateTheme(event.detail);
      } else {
        console.error(`Cannot change theme: invalid theme '${event.detail}', expected 'dark' or 'light'`);
      }
    },
    [updateTheme]
  );

  // The round trip turns `NaN` and infinities into `null` and drops undefined properties, as it does for
  // a form's answers, since `$Json` rejects them all. Only it is guarded: a host reports its own failed saves.
  const handleDoneEvent = useCallback(
    (event: CustomEvent<unknown>) => {
      let data: Json;
      try {
        data = $Json.parse(JSON.parse(JSON.stringify(event.detail, refuseLossyValue)));
      } catch (error) {
        console.error(error);
        addNotification({
          message: t({
            en: 'This instrument returned results that cannot be processed, so nothing was saved. Contact the platform administrator.',
            es: 'Este instrumento devolvió resultados que no se pueden procesar, por lo que no se guardó nada. Comuníquese con el administrador de la plataforma.',
            fr: "Cet instrument a renvoyé des résultats qui ne peuvent pas être traités, donc rien n'a été enregistré. Contactez l'administrateur de la plateforme."
          }),
          type: 'error'
        });
        return;
      }
      void onSubmit({ data, kind: 'INTERACTIVE' });
    },
    [addNotification, onSubmit, t]
  );

  const staticAssetsErrorMessage = t({
    en: 'This browser could not prepare the files this instrument needs, so the instrument cannot run correctly. Contact the platform administrator.',
    es: 'Este navegador no pudo preparar los archivos que necesita este instrumento, por lo que el instrumento no puede funcionar correctamente. Comuníquese con el administrador de la plataforma.',
    fr: "Ce navigateur n'a pas pu préparer les fichiers dont cet instrument a besoin, donc l'instrument ne peut pas fonctionner correctement. Contactez l'administrateur de la plateforme."
  });

  const handleStaticAssetsErrorEvent = useCallback(
    (event: CustomEvent<StaticAssetsError>) => {
      if (event.detail.isRendered) {
        addNotification({ message: staticAssetsErrorMessage, type: 'error' });
      } else {
        setHasFailedToLoad(true);
      }
    },
    [addNotification, staticAssetsErrorMessage]
  );

  const handleToggleFullScreen = async () => {
    if (!document.fullscreenElement) {
      await iFrameRef.current?.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  };

  useEffect(() => {
    if (defaultFullscreen && hasSelectedLanguage) {
      iFrameRef.current?.requestFullscreen().catch((error: unknown) => {
        console.error(error);
      });
    }
  }, [hasSelectedLanguage]);

  // Covers both entering and leaving fullscreen, however it was triggered: the button here, the
  // instrument asking to start fullscreen, or the participant pressing escape.
  useEffect(() => {
    const handler = () => {
      if (!document.fullscreenElement || document.fullscreenElement === iFrameRef.current) {
        handleFocusIFrame();
      }
    };
    document.addEventListener('fullscreenchange', handler, false);
    return () => document.removeEventListener('fullscreenchange', handler, false);
  }, [handleFocusIFrame]);

  useEffect(() => {
    if (enableLanguageLock && selectedLanguage) {
      onLockLanguage(selectedLanguage);
    }
  }, [selectedLanguage]);

  useEffect(() => {
    document.addEventListener('changeLanguage', handleChangeLanguageEvent, false);
    return () => document.removeEventListener('changeLanguage', handleChangeLanguageEvent, false);
  }, [handleChangeLanguageEvent]);

  useEffect(() => {
    document.addEventListener('changeTheme', handleChangeThemeEvent, false);
    return () => document.removeEventListener('changeTheme', handleChangeThemeEvent, false);
  }, [handleChangeThemeEvent]);

  useEffect(() => {
    document.addEventListener('done', handleDoneEvent, false);
    return () => document.removeEventListener('done', handleDoneEvent, false);
  }, [handleDoneEvent]);

  useEffect(() => {
    document.addEventListener('staticAssetsError', handleStaticAssetsErrorEvent, false);
    return () => document.removeEventListener('staticAssetsError', handleStaticAssetsErrorEvent, false);
  }, [handleStaticAssetsErrorEvent]);

  useEffect(() => {
    const handler = (event: CustomEvent<RuntimeNotification>) => addNotification(event.detail);
    document.addEventListener('addNotification', handler, false);
    return () => document.removeEventListener('addNotification', handler, false);
  }, []);

  // Removing the iframe also ends its fullscreen, or the request for it, which would hide the error.
  if (hasFailedToLoad) {
    return (
      <ContentPlaceholder
        message={staticAssetsErrorMessage}
        title={t({
          en: 'Failed to Load Instrument',
          es: 'Error al cargar el instrumento',
          fr: "Échec du chargement de l'instrument"
        })}
      />
    );
  }

  const dimensions = `${(100 / scale) * 100}%`;

  return (
    <div className="flex h-full w-full flex-col">
      {hasSelectedLanguage ? (
        <>
          <div className="text-muted-foreground mb-2 flex items-center justify-end gap-2">
            <span className="text-foreground-muted text-sm">{scale}%</span>
            <Button
              aria-label={t({ en: 'Zoom Out', es: 'Alejar', fr: 'Zoom arrière' })}
              size="icon"
              type="button"
              variant="outline"
              onClick={() => {
                if (scale > 25) {
                  setScale(scale - 25);
                }
              }}
            >
              <ZoomOutIcon />
            </Button>
            <Button
              aria-label={t({ en: 'Zoom In', es: 'Acercar', fr: 'Zoom avant' })}
              size="icon"
              type="button"
              variant="outline"
              onClick={() => setScale(scale + 25)}
            >
              <ZoomInIcon />
            </Button>
            <Separator className="mx-1 h-6" orientation="vertical" />
            <Button
              aria-label={t({ en: 'Full Screen', es: 'Pantalla completa', fr: 'Plein écran' })}
              size="icon"
              type="button"
              variant="outline"
              onClick={() => void handleToggleFullScreen()}
            >
              <FullscreenIcon />
            </Button>
            {enableLanguageToggle && supportedLanguages.length > 1 && (
              <DropdownMenu>
                <DropdownMenu.Trigger asChild>
                  <Button
                    aria-label={t({ en: 'Change Language', es: 'Cambiar idioma', fr: 'Changer la langue' })}
                    size="icon"
                    type="button"
                    variant="outline"
                  >
                    <LanguagesIcon />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end">
                  {supportedLanguages.map((language) => (
                    <DropdownMenu.Item
                      key={language}
                      onSelect={() => {
                        if (isLocked) {
                          setIsLockDialogRequested(true);
                          return;
                        }
                        onChangeLanguage(language);
                      }}
                    >
                      {LANGUAGE_LABELS[language][resolvedLanguage]}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu>
            )}
          </div>
          <div className="h-full w-full overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
            <iframe
              allow="fullscreen"
              className="origin-top-left"
              data-bundle={bundle}
              lang={language}
              name="interactive-instrument"
              ref={iFrameRef}
              src="/runtime/v1/@opendatacapture/runtime-internal/interactive/iframe.html"
              style={{ backgroundColor: 'white', height: dimensions, scale: `${scale}%`, width: dimensions }}
              title="Open Data Capture - Interactive Instrument"
              onLoad={handleFocusIFrame}
            />
          </div>
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center p-6">
          <div className="flex w-full max-w-lg flex-col gap-8">
            <h2 className="text-center text-2xl font-semibold tracking-tight">
              {t({ en: 'Select Language', es: 'Seleccionar idioma', fr: 'Sélectionnez une langue' })}
            </h2>
            <div className="flex flex-col gap-2.5">
              {supportedLanguages.map((language) => {
                const otherLanguage = supportedLanguages.find((supported) => supported !== language);
                return (
                  <button
                    className="group flex items-center justify-between rounded-lg border border-slate-200 px-5 py-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none dark:border-slate-700 dark:hover:bg-slate-900/50"
                    key={language}
                    type="button"
                    onClick={() => {
                      onChangeLanguage(language);
                      setSelectedLanguage(language);
                    }}
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-base font-medium">{LANGUAGE_LABELS[language][language]}</span>
                      {otherLanguage && (
                        <span className="text-muted-foreground text-xs">
                          {LANGUAGE_LABELS[language][otherLanguage]}
                        </span>
                      )}
                    </div>
                    <ChevronRightIcon className="text-muted-foreground group-hover:text-foreground h-5 w-5 transition-transform group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <Dialog open={isLockDialogOpen} onOpenChange={setIsLockDialogRequested}>
        <Dialog.Content {...lockDialogFocus}>
          <Dialog.Header>
            <Dialog.Title>
              {t({
                en: 'Cannot Change Language',
                es: 'No se puede cambiar el idioma',
                fr: 'Impossible de changer la langue'
              })}
            </Dialog.Title>
            <Dialog.Description>
              {t({
                en: 'The language cannot be changed during this instrument.',
                es: 'El idioma no se puede cambiar mientras se administra este instrumento.',
                fr: "La langue ne peut pas être modifiée pendant l'administration de cet instrument."
              })}
            </Dialog.Description>
          </Dialog.Header>
          <Dialog.Footer>
            <Button
              ref={lockDialogButtonRef}
              type="button"
              variant="primary"
              onClick={() => setIsLockDialogRequested(false)}
            >
              {t({ en: 'OK', es: 'Aceptar', fr: 'OK' })}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>
    </div>
  );
});

export type InteractiveContentSubmitResult = {
  data: Json;
  kind: Extract<InstrumentKind, 'INTERACTIVE'>;
};

export type InteractiveContentProps = {
  bundle: string;
  instrument: AnyUnilingualInteractiveInstrument & { supportedLanguages: Language[] };
  /** The language the instrument runs in, held by the host instead of the interface language. */
  language: InterfaceLanguage;
  onChangeLanguage: (language: InterfaceLanguage) => void;
  /**
   * Called with the language a lock engages on. The host holds the instrument to it from then on,
   * since a host whose language follows the interface would otherwise move it when that changes.
   */
  onLockLanguage: (language: InterfaceLanguage) => void;
  onSubmit: (result: InteractiveContentSubmitResult) => Promisable<void>;
  /** Whether the host already settled the language, skipping the instrument's own selection screen. */
  skipLanguageSelect: boolean;
};

// eslint-disable-next-line react/function-component-definition -- the named function passed to memo gives the component its display name
export const InteractiveContent = React.memo<InteractiveContentProps>(function InteractiveContent(props) {
  return <_InteractiveContent {...props} />;
});
