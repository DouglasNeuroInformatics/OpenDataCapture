import React from 'react';

import { Button, Table } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CopyButton } from '@opendatacapture/react-core';

import { StepLayout } from '@/components/BulkRemoteAssignmentWizard/StepLayout';
import { WizardTable } from '@/components/BulkRemoteAssignmentWizard/WizardTable';
import { COPY_LINK_LABEL } from '@/utils/assignment-link';

/** Two example rows: enough to show that the screen holds one link per subject. */
const EXAMPLE_LINKS = [
  { subjectId: 'ABC123', url: 'https://example.org/assignments/8f2a1c' },
  { subjectId: 'DEF456', url: 'https://example.org/assignments/4b7e95' }
];

/**
 * A drawing of the screen the bulk wizard ends on, shown in the tutorial where the page's own
 * content is. Reaching the real one means creating a real batch, which is the one thing a tutorial
 * must not do, so the step shows this instead. The links and identifiers in it are examples.
 */
export const BulkLinksPreview = () => {
  const { t } = useTranslation();

  return (
    <div className="max-w-2xl pt-4" data-testid="bulk-links-preview">
      <StepLayout
        description={t({
          en: 'Each subject has a link below. Copy them, or download a CSV to share with whoever is sending them out.',
          es: 'Cada sujeto tiene un enlace a continuación. Cópielos o descargue un CSV para compartirlo con quien los enviará.',
          fr: 'Chaque sujet a un lien ci-dessous. Copiez-les ou téléchargez un CSV à transmettre à la personne qui les enverra.'
        })}
        footer={
          <div
            className="flex w-full flex-wrap items-center justify-end gap-2"
            data-testid="bulk-links-preview-actions"
          >
            <Button className="mr-auto" type="button" variant="outline">
              {t({ en: 'Create More', es: 'Crear más', fr: "En créer d'autres" })}
            </Button>
            <Button data-testid="bulk-links-preview-email" type="button" variant="outline">
              {t({ en: 'Email All (2)', es: 'Enviar todos (2)', fr: 'Tout envoyer (2)' })}
            </Button>
            <Button type="button" variant="primary">
              {t({ en: 'Copy All Links', es: 'Copiar todos los enlaces', fr: 'Copier tous les liens' })}
            </Button>
            <Button type="button">{t({ en: 'Download CSV', es: 'Descargar el CSV', fr: 'Télécharger le CSV' })}</Button>
          </div>
        }
        step={null}
        title={t({ en: '2 Assignments Created', es: '2 tareas creadas', fr: '2 tâches créées' })}
      >
        <WizardTable
          head={
            <React.Fragment>
              <Table.Head>{t({ en: 'Subject', es: 'Sujeto', fr: 'Sujet' })}</Table.Head>
              <Table.Head>{t({ en: 'Link', es: 'Enlace', fr: 'Lien' })}</Table.Head>
              <Table.Head className="w-12" />
            </React.Fragment>
          }
        >
          {EXAMPLE_LINKS.map(({ subjectId, url }) => (
            <Table.Row key={subjectId}>
              <Table.Cell className="font-medium">{subjectId}</Table.Cell>
              <Table.Cell className="text-muted-foreground max-w-0 truncate text-xs">{url}</Table.Cell>
              <Table.Cell>
                <CopyButton label={COPY_LINK_LABEL} size="icon" text={url} variant="outline" />
              </Table.Cell>
            </Table.Row>
          ))}
        </WizardTable>
      </StepLayout>
    </div>
  );
};
