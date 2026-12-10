import React, { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { FileCheckIcon, MonitorIcon, PrinterIcon } from 'lucide-react';

import type { NavigationBlockerComponent } from '../NavigationBlockerDialog';

export type InstrumentRendererContainerProps = {
  children: React.ReactNode;
  className?: string;
  index: 0 | 1 | 2;
  NavigationBlocker?: NavigationBlockerComponent;
};

export const InstrumentRendererContainer = ({
  children,
  className,
  index,
  NavigationBlocker
}: InstrumentRendererContainerProps) => {
  const { resolvedLanguage, t } = useTranslation();

  const steps = useMemo(
    () => [
      {
        icon: FileCheckIcon,
        label: t({
          en: 'Overview',
          es: 'Descripción general',
          fr: 'Aperçu'
        })
      },
      {
        icon: MonitorIcon,
        label: t({
          en: 'Content',
          es: 'Contenido',
          fr: 'Contenu'
        })
      },
      {
        icon: PrinterIcon,
        label: t({
          en: 'Summary',
          es: 'Resumen',
          fr: 'Résumé'
        })
      }
    ],
    [resolvedLanguage]
  );

  return (
    <div className={cn('flex h-full w-full flex-col', className)}>
      <div className="mb-10 flex items-start">
        {steps.map((step, i) => (
          <div className="relative flex min-w-0 flex-1 flex-col items-center" key={i}>
            <div
              className={cn(
                'h-12 w-12 rounded-full bg-sky-700 py-3 text-white transition duration-500 ease-in-out',
                i > index && 'bg-slate-200 dark:bg-slate-700'
              )}
              data-testid="stepper-icon"
            >
              <step.icon style={{ height: '100%', width: '100%' }} />
            </div>
            {i !== steps.length - 1 && (
              <div
                aria-hidden="true"
                className={cn(
                  'absolute top-6 left-[calc(50%+1.5rem)] w-[calc(100%-3rem)] border-t-2 transition duration-500 ease-in-out',
                  i >= index ? 'border-slate-200 dark:border-slate-700' : 'border-sky-700'
                )}
                data-testid="stepper-connector"
              />
            )}
            <span className="text-muted-foreground mt-2 text-center text-xs font-medium uppercase">{step.label}</span>
          </div>
        ))}
      </div>
      {children}
      {NavigationBlocker && (
        <NavigationBlocker
          active={index === 1}
          message={t({
            en: 'Are you sure you want to leave this page? Your responses to this instrument have not been saved and will be lost.',
            es: '¿Seguro que desea salir de esta página? Sus respuestas a este instrumento no se han guardado y se perderán.',
            fr: "Êtes-vous sûr de vouloir quitter cette page ? Vos réponses à cet instrument n'ont pas été enregistrées et seront perdues."
          })}
        />
      )}
    </div>
  );
};
