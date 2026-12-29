import type React from 'react';

import { Input, Label, TextArea } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { LANGUAGE_LABELS } from '@/utils/language';

import type { BrandingEditor } from '../hooks';
import type { BrandingTextField } from '../types';

type BrandingTextFieldsProps = {
  editor: BrandingEditor;
  field: BrandingTextField;
  maxLength: number;
  placeholder?: string;
  /** The height of a multi-line input; omitted for a single line. */
  rows?: number;
};

/** One input per language for a text of the branding panel. */
export const BrandingTextFields = ({ editor, field, maxLength, placeholder, rows }: BrandingTextFieldsProps) => {
  const { t } = useTranslation();
  const { form, textLanguages, updateText } = editor;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {textLanguages.map((language) => {
        const id = `${field}-${language}`;
        const inputProps = {
          id,
          maxLength,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            updateText(field, language, e.target.value);
          },
          placeholder,
          value: form[field][language]
        };
        return (
          <div className="flex flex-col gap-2" key={language}>
            <Label htmlFor={id}>{t(LANGUAGE_LABELS[language])}</Label>
            {rows ? <TextArea {...inputProps} rows={rows} /> : <Input {...inputProps} />}
          </div>
        );
      })}
    </div>
  );
};
