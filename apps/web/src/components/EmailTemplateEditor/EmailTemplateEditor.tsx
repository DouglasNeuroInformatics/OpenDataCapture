import React from 'react';

import { Button, Input, Label, TextArea } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@opendatacapture/schemas/core';
import type { MailTemplate } from '@opendatacapture/schemas/mail';

import { LanguageSelect } from '@/components/LanguageSelect';

export type EmailTemplateEditorProps = {
  error?: string;
  /** Namespaces the control ids and test ids, so two editors can coexist on one page. */
  idPrefix: string;
  /** The languages to offer in the language picker; defaults to all supported languages. */
  languages?: readonly Language[];
  /** Omit to show the template read-only. */
  onChange?: (template: MailTemplate) => void;
  template: MailTemplate;
  /** Placeholder names offered as insert buttons above the body. */
  variables?: readonly string[];
};

/** Authors the per-language subject and body of an email template. */
export const EmailTemplateEditor = ({
  error,
  idPrefix,
  languages,
  onChange,
  template,
  variables = []
}: EmailTemplateEditorProps) => {
  const { resolvedLanguage, t } = useTranslation();
  const [language, setLanguage] = React.useState<Language>(resolvedLanguage);
  // Where the caret was when the body last lost focus, so an inserted placeholder lands there
  // rather than always at the end. Kept with the text it was in, since the position means nothing in
  // a body the caller has replaced.
  const bodyCursorRef = React.useRef<null | { body: string; end: number; start: number }>(null);

  const body = template.body[language] ?? '';
  const subject = template.subject[language] ?? '';

  const handleLanguageChange = (nextLanguage: Language) => {
    // Another language's body may hold the same text, but nothing in it was selected.
    bodyCursorRef.current = null;
    setLanguage(nextLanguage);
  };

  const insertVariable = (edit: (template: MailTemplate) => void, variable: string) => {
    const tag = `{{${variable}}}`;
    const cursor = bodyCursorRef.current;
    if (cursor?.body !== body) {
      edit({ ...template, body: { ...template.body, [language]: body ? `${body} ${tag}` : tag } });
      return;
    }
    const nextBody = body.slice(0, cursor.start) + tag + body.slice(cursor.end);
    const caret = cursor.start + tag.length;
    bodyCursorRef.current = { body: nextBody, end: caret, start: caret };
    edit({ ...template, body: { ...template.body, [language]: nextBody } });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-language`}>{t({ en: 'Language', es: 'Idioma', fr: 'Langue' })}</Label>
        <LanguageSelect
          data-testid={`${idPrefix}-language`}
          id={`${idPrefix}-language`}
          options={languages}
          value={language}
          onChange={handleLanguageChange}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-subject`}>{t({ en: 'Subject', es: 'Asunto', fr: 'Objet' })}</Label>
        <Input
          data-testid={`${idPrefix}-subject`}
          id={`${idPrefix}-subject`}
          readOnly={!onChange}
          value={subject}
          onChange={
            onChange &&
            ((event) => onChange({ ...template, subject: { ...template.subject, [language]: event.target.value } }))
          }
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={`${idPrefix}-body`}>{t({ en: 'Body', es: 'Cuerpo', fr: 'Corps' })}</Label>
          {onChange && variables.length > 0 && (
            // Named so a tutorial can point at the placeholders as one control rather than at a
            // single button, since what the step explains is the pair of them.
            <div className="flex flex-wrap items-center gap-1.5" data-testid={`${idPrefix}-insert`}>
              <span className="text-muted-foreground text-xs">
                {t({ en: 'Insert:', es: 'Insertar:', fr: 'Insérer :' })}
              </span>
              {variables.map((variable) => {
                // Placeholder syntax, not copy — it must render verbatim in every language.
                const tag = `{{${variable}}}`;
                return (
                  <Button
                    className="h-6 px-2 font-mono text-xs"
                    data-testid={`${idPrefix}-insert-${variable}`}
                    key={variable}
                    size="sm"
                    type="button"
                    variant="outline"
                    onClick={() => insertVariable(onChange, variable)}
                  >
                    {tag}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
        <TextArea
          className="min-h-60"
          data-testid={`${idPrefix}-body`}
          id={`${idPrefix}-body`}
          readOnly={!onChange}
          value={body}
          onBlur={(event: React.FocusEvent<HTMLTextAreaElement>) => {
            bodyCursorRef.current = {
              body: event.currentTarget.value,
              end: event.currentTarget.selectionEnd,
              start: event.currentTarget.selectionStart
            };
          }}
          onChange={
            onChange &&
            ((event) => onChange({ ...template, body: { ...template.body, [language]: event.target.value } }))
          }
        />
        {error && (
          <p className="text-destructive text-xs font-medium" data-testid={`${idPrefix}-error`}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
};
