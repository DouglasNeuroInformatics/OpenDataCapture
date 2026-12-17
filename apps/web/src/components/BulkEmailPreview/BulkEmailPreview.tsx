import { Button, Label, Select } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

/** An inert example of the email confirmation dialog, with no send controller or real recipients. */
export const BulkEmailPreview = () => {
  const { t } = useTranslation();

  return (
    <div className="max-w-md pt-4">
      <div
        inert
        className="bg-background flex flex-col gap-4 rounded-lg border p-6 shadow-lg"
        data-testid="bulk-email-preview"
      >
        <h2 className="text-lg font-semibold">{t({ en: 'Email All', es: 'Enviar todos', fr: 'Tout envoyer' })}</h2>
        <p className="text-muted-foreground text-sm">
          {t({
            en: 'Send one email to each of 2 subjects, listing every link assigned to them. A subject who has received their links is not emailed again.',
            es: 'Enviar un correo a cada uno de 2 sujetos, con todos los enlaces asignados. Un sujeto que reciba sus enlaces no recibe otro correo.',
            fr: 'Envoyer un courriel à chacun des 2 sujets, avec tous les liens qui leur sont attribués. Un sujet qui a reçu ses liens ne reçoit pas de nouveau courriel.'
          })}
        </p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="preview-email-template">
            {t({ en: 'Email Template', es: 'Plantilla de correo', fr: 'Modèle de courriel' })}
          </Label>
          <Select value="default">
            <Select.Trigger id="preview-email-template">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="default">
                {t({ en: 'Built-In Default', es: 'Predeterminada integrada', fr: 'Modèle par défaut' })}
              </Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="preview-email-language">
            {t({ en: 'Email Language', es: 'Idioma del correo', fr: 'Langue du courriel' })}
          </Label>
          <Select value="en">
            <Select.Trigger id="preview-email-language">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="en">{t({ en: 'English', es: 'Inglés', fr: 'Anglais' })}</Select.Item>
            </Select.Content>
          </Select>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline">
            {t('core.cancel')}
          </Button>
          <Button type="button" variant="primary">
            {t({ en: 'Email', es: 'Enviar', fr: 'Envoyer' })}
          </Button>
        </div>
      </div>
    </div>
  );
};
