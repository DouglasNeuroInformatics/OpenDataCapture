import { Button, Input, Label, Select, TextArea } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { PencilIcon, Trash2Icon } from 'lucide-react';

import { ASSIGNMENT_TEMPLATE_VARS } from '@/utils/email-template';

/** The name the example template carries, in every language: a group would write one of its own. */
const EXAMPLE_NAME = 'Baseline Invitation';

/** Placeholder syntax, not copy - it must render verbatim in every language, as the editor does. */
const VARIABLE_TAGS = ASSIGNMENT_TEMPLATE_VARS.map((variable) => `{{${variable}}}`);

type EmailTemplatePreviewProps = {
  /** The row a group's own template is listed as, or the dialog its pencil opens. */
  view: 'edit' | 'row';
};

/**
 * Inert drawings of a template a group has written: the row it is listed as, with the pencil and
 * trash can only a group's own template carries, and the dialog the pencil opens. Drawn rather than
 * shown for real, because a group that has written no template has neither, and because nothing a
 * tutorial does may edit or delete a message the group actually sends.
 */
export const EmailTemplatePreview = ({ view }: EmailTemplatePreviewProps) => {
  const { t } = useTranslation();

  if (view === 'row') {
    return (
      <div className="flex h-full items-start justify-center pt-24">
        <div
          inert
          className="border-border bg-background flex w-full max-w-3xl flex-wrap items-center gap-2 rounded-md border p-2 shadow-lg"
          data-testid="template-preview-row"
        >
          <span className="flex-1 text-sm font-medium">{EXAMPLE_NAME}</span>
          <Button
            aria-label={t({ en: 'Edit', es: 'Editar', fr: 'Modifier' })}
            data-testid="template-preview-edit"
            size="icon"
            type="button"
            variant="outline"
          >
            <PencilIcon className="h-4 w-4" />
          </Button>
          <Button
            aria-label={t('core.delete')}
            data-testid="template-preview-delete"
            size="icon"
            type="button"
            variant="danger"
          >
            <Trash2Icon className="h-4 w-4" />
          </Button>
          <Button className="w-28 justify-center" size="sm" type="button" variant="outline">
            {t({ en: 'Set Default', es: 'Establecer como predeterminada', fr: 'Définir par défaut' })}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center">
      <div
        inert
        className="bg-background flex w-full max-w-lg flex-col gap-3 rounded-md border p-6 shadow-lg"
        data-testid="template-preview-edit-dialog"
      >
        <h2 className="text-lg font-semibold">
          {t({ en: 'Edit Template', es: 'Editar plantilla', fr: 'Modifier le modèle' })}
        </h2>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="template-preview-name">{t({ en: 'Name', es: 'Nombre', fr: 'Nom' })}</Label>
          <Input readOnly id="template-preview-name" value={EXAMPLE_NAME} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="template-preview-language">{t({ en: 'Language', es: 'Idioma', fr: 'Langue' })}</Label>
          <Select value="en">
            <Select.Trigger className="w-45" id="template-preview-language">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="en">{t({ en: 'English', es: 'Inglés', fr: 'Anglais' })}</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="template-preview-subject">{t({ en: 'Subject', es: 'Asunto', fr: 'Objet' })}</Label>
          <Input
            readOnly
            id="template-preview-subject"
            value={t({
              en: 'Your Open Data Capture assignment',
              es: 'Su tarea de Open Data Capture',
              fr: 'Votre tâche Open Data Capture'
            })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="template-preview-body">{t({ en: 'Body', es: 'Cuerpo', fr: 'Corps' })}</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground text-xs">
                {t({ en: 'Insert:', es: 'Insertar:', fr: 'Insérer :' })}
              </span>
              {VARIABLE_TAGS.map((tag) => (
                <Button className="h-6 px-2 font-mono text-xs" key={tag} size="sm" type="button" variant="outline">
                  {tag}
                </Button>
              ))}
            </div>
          </div>
          <TextArea
            readOnly
            className="min-h-24"
            id="template-preview-body"
            rows={3}
            value={t({
              en: `Hello,\n\nPlease complete your assessment at ${VARIABLE_TAGS[0]}. The link stops working on ${VARIABLE_TAGS[1]}.`,
              es: `Hola:\n\nComplete su evaluación en ${VARIABLE_TAGS[0]}. El enlace deja de funcionar el ${VARIABLE_TAGS[1]}.`,
              fr: `Bonjour,\n\nVeuillez remplir votre évaluation à l’adresse ${VARIABLE_TAGS[0]}. Le lien cesse de fonctionner le ${VARIABLE_TAGS[1]}.`
            })}
          />
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" type="button" variant="outline">
            {t('core.cancel')}
          </Button>
          <Button className="flex-1" type="button" variant="primary">
            {t('core.save')}
          </Button>
        </div>
      </div>
    </div>
  );
};
