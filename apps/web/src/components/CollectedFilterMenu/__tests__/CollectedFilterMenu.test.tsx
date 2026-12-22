import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_COLLECTED_FILTER } from '@/utils/collected-filter';

import { CollectedFilterMenu } from '../CollectedFilterMenu';

import '@/services/i18n';

vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: { displayTimeZone: 'UTC' } })
}));

describe('CollectedFilterMenu', () => {
  afterEach(() => {
    cleanup();
    i18n.changeLanguage('en');
  });

  it.each([
    [
      'en',
      ['Any Time', 'Past Week', 'Past Month', 'Past 3 Months', 'Past 6 Months', 'Past Year', 'Past 2 Years', 'Custom']
    ],
    [
      'es',
      [
        'Cualquier fecha',
        'Última semana',
        'Último mes',
        'Últimos 3 meses',
        'Últimos 6 meses',
        'Último año',
        'Últimos 2 años',
        'Personalizado'
      ]
    ],
    [
      'fr',
      [
        'Toute période',
        'Semaine écoulée',
        'Mois écoulé',
        '3 derniers mois',
        '6 derniers mois',
        'Année écoulée',
        '2 dernières années',
        'Personnalisé'
      ]
    ]
  ] as const)('should name the rolling windows as past periods in %s, not as calendar ones', (language, labels) => {
    i18n.changeLanguage(language);
    render(<CollectedFilterMenu testIdPrefix="test" value={DEFAULT_COLLECTED_FILTER} onChange={vi.fn()} />);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(labels);
  });
});
