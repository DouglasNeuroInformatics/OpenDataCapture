import React from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

type ListedError = {
  /** Optional detail lines rendered beneath the message, such as the rows a refusal names. */
  items?: string[];
  /** The already-translated message. */
  message: string;
  /** 1-based index of the offending row as the user sees it in their file, when it is row-specific. */
  row?: number;
};

/**
 * Every failure the wizard shows goes through here. Messages arrive already sanitized - the parser
 * never puts a value from the user's file into one - so this only has to render them.
 */
export const ErrorList = ({ errors }: { errors: ListedError[] }) => {
  const { t } = useTranslation();
  if (errors.length === 0) {
    return null;
  }
  return (
    <div
      className="bg-destructive text-destructive-foreground rounded-md border p-4"
      data-testid="bulk-error-list"
      role="alert"
    >
      <p className="mb-2 text-sm font-semibold">
        {t({
          en: 'Nothing has been created. Fix the following and try again:',
          es: 'No se ha creado nada. Corrija lo siguiente y vuelva a intentarlo:',
          fr: 'Rien n’a été créé. Corrigez ce qui suit et réessayez :'
        })}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {errors.map((error, index) => (
          <li key={index}>
            {error.row !== undefined && (
              <span className="font-medium">
                {t({ en: `Row ${error.row}: `, es: `Fila ${error.row}: `, fr: `Ligne ${error.row} : ` })}
              </span>
            )}
            {error.message}
            {error.items && error.items.length > 0 && (
              // Capped and scrollable: a refusal can name hundreds of subjects, and the actions
              // below it must stay reachable without hunting for them.
              <ul className="border-destructive/30 mt-1 max-h-40 list-none space-y-0.5 overflow-y-auto border-l pl-3 text-xs">
                {error.items.map((item, itemIndex) => (
                  <li key={itemIndex}>{item}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export type { ListedError };
