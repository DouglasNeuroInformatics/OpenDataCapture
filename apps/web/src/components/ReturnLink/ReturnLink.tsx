import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { ChevronLeftIcon } from '@heroicons/react/24/solid';
import { Link } from '@tanstack/react-router';
import type { LinkProps } from '@tanstack/react-router';

type ReturnLinkProps = {
  'data-testid'?: string;
  /** The list the page was opened from */
  to: LinkProps['to'];
};

/** The way back to a list from a page that adds to or manages one of its entries. */
export const ReturnLink = ({ 'data-testid': testId, to }: ReturnLinkProps) => {
  const { t } = useTranslation();
  return (
    <Link
      className="text-muted-foreground focus-visible:ring-ring flex items-center gap-0.5 self-start rounded-sm text-[11px] font-semibold tracking-widest uppercase transition-colors hover:text-blue-600 focus-visible:ring-1 focus-visible:outline-hidden dark:hover:text-blue-400"
      data-testid={testId}
      to={to}
    >
      <ChevronLeftIcon className="h-3.5 w-3.5" />
      {t({ en: 'Return', es: 'Volver', fr: 'Retour' })}
    </Link>
  );
};
