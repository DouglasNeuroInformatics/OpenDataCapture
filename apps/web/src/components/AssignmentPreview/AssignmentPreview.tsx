import { Button, Input, Label, Select } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { CopyButton } from '@opendatacapture/react-core';
import { match } from 'ts-pattern';

import { QRCode } from '@/components/QRCode';
import { COPY_LINK_LABEL } from '@/utils/assignment-link';
import { exampleExpiryDate } from '@/utils/walkthrough';

const EXAMPLE_URL = 'https://example.org/assignments/example?lang=en';

type AssignmentPreviewProps = {
  view: 'create' | 'email' | 'language' | 'link' | 'manage';
};

/** Inert samples of the assignment panels; no real assignment, send or cancel controller. */
export const AssignmentPreview = ({ view }: AssignmentPreviewProps) => {
  const { t } = useTranslation();

  // The create form is a dialog on the real screen, so it is drawn centred; every other panel is the
  // slide-over the page opens against its right edge.
  const isDialog = view === 'create';

  return (
    <div className={cn('flex h-full', isDialog ? 'items-center justify-center' : 'justify-end')}>
      <div
        inert
        className={cn(
          'bg-background flex w-full flex-col gap-4 overflow-y-auto border p-6 shadow-lg',
          isDialog ? 'max-w-lg rounded-md' : 'max-w-md'
        )}
        data-testid="assignment-preview"
      >
        <h2 className="text-lg font-semibold">
          {match(view)
            .with('create', () => {
              return t({ en: 'Create Remote Assignment', es: 'Crear tarea remota', fr: 'Créer une tâche à distance' });
            })
            .with('language', () => {
              return t({ en: 'Languages Do Not Match', es: 'Los idiomas no coinciden', fr: 'Langues différentes' });
            })
            .otherwise(() => t({ en: 'Example Instrument', es: 'Instrumento de ejemplo', fr: 'Instrument d’exemple' }))}
        </h2>
        {view === 'create' && (
          <div className="flex flex-col gap-3" data-testid="assignment-preview-create">
            <p className="text-muted-foreground text-sm">
              {t({
                en: 'Assign "Example Instrument" to the current subject for remote completion.',
                es: 'Asignar "Instrumento de ejemplo" al sujeto actual para que la complete de forma remota.',
                fr: 'Assigner « Instrument d’exemple » au sujet actuel pour une réalisation à distance.'
              })}
            </p>
            <Label htmlFor="preview-assignment-language-choice">{t('core.language')}</Label>
            <Select value="automatic">
              <Select.Trigger id="preview-assignment-language-choice">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="automatic">
                  {t({
                    en: "The Subject's Browser Language",
                    es: 'El idioma del navegador del sujeto',
                    fr: 'La langue du navigateur du sujet'
                  })}
                </Select.Item>
              </Select.Content>
            </Select>
            <Label htmlFor="preview-assignment-expiry">
              {t({ en: 'Expires At', es: 'Vence el', fr: "Date d'expiration" })}
            </Label>
            <Input readOnly id="preview-assignment-expiry" type="date" value={exampleExpiryDate()} />
            <Label htmlFor="preview-assignment-redirect">
              {t({
                en: 'Redirect URL (Optional)',
                es: 'URL de redirección (opcional)',
                fr: 'URL de redirection (facultatif)'
              })}
            </Label>
            <Input readOnly id="preview-assignment-redirect" value="" />
            <p className="text-muted-foreground text-xs">
              {t({
                en: 'Where to send the subject once they finish. Must start with https://.',
                es: 'Adónde enviar al sujeto cuando termine. Debe comenzar con https://.',
                fr: "Adresse vers laquelle rediriger le sujet une fois qu'il a terminé. Doit commencer par https://."
              })}
            </p>
            <Button type="button">{t('core.submit')}</Button>
          </div>
        )}
        {view === 'language' && (
          <>
            <p className="text-muted-foreground text-sm">
              {t({
                en: 'This email will be written in French, but the link opens the instrument in English. Send it anyway?',
                es: 'Este correo se escribirá en francés, pero el enlace abre el instrumento en inglés. ¿Enviarlo de todos modos?',
                fr: 'Ce courriel sera rédigé en français, mais le lien ouvre l’instrument en anglais. L’envoyer quand même ?'
              })}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline">
                {t('core.cancel')}
              </Button>
              <Button type="button">
                {t({ en: 'Send Anyway', es: 'Enviar de todos modos', fr: 'Envoyer quand même' })}
              </Button>
            </div>
          </>
        )}
        {view === 'email' && (
          <div className="flex flex-col gap-3" data-testid="assignment-preview-email">
            <Label htmlFor="preview-assignment-template">
              {t({ en: 'Email Template', es: 'Plantilla de correo', fr: 'Modèle de courriel' })}
            </Label>
            <Select value="default">
              <Select.Trigger id="preview-assignment-template">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="default">
                  {t({ en: 'Built-In Default', es: 'Predeterminada integrada', fr: 'Modèle par défaut' })}
                </Select.Item>
              </Select.Content>
            </Select>
            <Label htmlFor="preview-assignment-language">
              {t({ en: 'Email Language', es: 'Idioma del correo', fr: 'Langue du courriel' })}
            </Label>
            <Select value="en">
              <Select.Trigger id="preview-assignment-language">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="en">{t({ en: 'English', es: 'Inglés', fr: 'Anglais' })}</Select.Item>
              </Select.Content>
            </Select>
            <Label htmlFor="preview-assignment-recipient">
              {t({
                en: 'Email Link to Participant',
                es: 'Enviar el enlace al participante por correo',
                fr: 'Envoyer le lien au participant par courriel'
              })}
            </Label>
            <Input readOnly id="preview-assignment-recipient" type="email" value="participant@example.org" />
            <Button type="button">
              {t({ en: 'Email Assignment', es: 'Enviar la tarea por correo', fr: 'Envoyer par courriel' })}
            </Button>
          </div>
        )}
        {(view === 'link' || view === 'manage') && (
          <>
            <p className="text-muted-foreground text-sm">
              {t({
                en: 'Share this link with the subject to complete the assignment remotely.',
                es: 'Comparta este enlace con el sujeto para que complete la tarea de forma remota.',
                fr: 'Partagez ce lien avec le sujet pour compléter la tâche à distance.'
              })}
            </p>
            <Label htmlFor="preview-assignment-link">
              {t({ en: 'Assignment Link', es: 'Enlace de la tarea', fr: 'Lien de la tâche' })}
            </Label>
            <div className="flex gap-2">
              <Input readOnly id="preview-assignment-link" value={EXAMPLE_URL} />
              <CopyButton label={COPY_LINK_LABEL} size="sm" text={EXAMPLE_URL} variant="outline" />
            </div>
            <div className="self-start" data-testid="assignment-preview-qr">
              <QRCode url={EXAMPLE_URL} />
            </div>
          </>
        )}
        {view === 'manage' && (
          <div className="mt-auto flex flex-col gap-2" data-testid="assignment-preview-management">
            <Button type="button" variant="danger">
              {t('core.cancel')}
            </Button>
            <Button disabled type="button" variant="secondary">
              {t('datahub.assignments.resendNotification')}
            </Button>
          </div>
        )}
        {(view === 'link' || view === 'email') && (
          <Button className="mt-auto" type="button" variant="secondary">
            {t('core.close')}
          </Button>
        )}
      </div>
    </div>
  );
};
