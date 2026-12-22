import React from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { FilterMenuField } from '@/components/FilterMenuField';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { selectCollectedPreset } from '@/utils/collected-filter';
import type { CollectedFilter, CollectedPreset } from '@/utils/collected-filter';
import { dateBoundary } from '@/utils/date-time';

type CollectedFilterMenuProps = {
  onChange: (next: CollectedFilter) => void;
  /** Prefixed onto each control's `data-testid`, so two tables on different pages stay addressable */
  testIdPrefix: string;
  value: CollectedFilter;
};

/**
 * The collection-date window control, shared by the subject and instrument listings so both narrow
 * by date the same way.
 */
export const CollectedFilterMenu = ({ onChange, testIdPrefix, value }: CollectedFilterMenuProps) => {
  const { t } = useTranslation();
  const { displayTimeZone, formatISODate } = useDateFormatters();

  const collectedLabel = t({ en: 'Collected', es: 'Recopilado', fr: 'Collecté' });

  return (
    <React.Fragment>
      <FilterMenuField label={t({ en: 'Collected:', es: 'Recopilado:', fr: 'Collecté :' })}>
        {/* A native select renders with the user agent's own white background, which reads as a
            bright block in dark mode — so it carries the popover surface tokens explicitly, and
            the options do too, since those are painted separately. */}
        <select
          className="bg-popover text-foreground [&>option]:bg-popover [&>option]:text-foreground pointer-events-auto rounded-sm border-b pb-0.5"
          data-testid={`${testIdPrefix}-collected-preset`}
          value={value.preset}
          onChange={(event) => {
            onChange(selectCollectedPreset(event.target.value as CollectedPreset, value, displayTimeZone));
          }}
        >
          <option value="all">{t({ en: 'Any Time', es: 'Cualquier fecha', fr: 'Toute période' })}</option>
          <option value="pastWeek">{t({ en: 'Past Week', es: 'Última semana', fr: 'Semaine écoulée' })}</option>
          <option value="pastMonth">{t('datahub.visualization.timeframeOptions.month')}</option>
          <option value="pastThreeMonths">
            {t({ en: 'Past 3 Months', es: 'Últimos 3 meses', fr: '3 derniers mois' })}
          </option>
          <option value="pastSixMonths">
            {t({ en: 'Past 6 Months', es: 'Últimos 6 meses', fr: '6 derniers mois' })}
          </option>
          <option value="pastYear">{t('datahub.visualization.timeframeOptions.year')}</option>
          <option value="pastTwoYears">
            {t({ en: 'Past 2 Years', es: 'Últimos 2 años', fr: '2 dernières années' })}
          </option>
          <option value="custom">{t({ en: 'Custom', es: 'Personalizado', fr: 'Personnalisé' })}</option>
        </select>
      </FilterMenuField>
      {value.preset === 'custom' && (
        <React.Fragment>
          <FilterMenuField group={collectedLabel} label={t({ en: 'Min:', es: 'Mín.:', fr: 'Min :' })}>
            <input
              className="bg-popover text-foreground pointer-events-auto rounded-sm border-b pb-0.5"
              data-testid={`${testIdPrefix}-collected-min`}
              type="date"
              value={value.min ? formatISODate(value.min) : ''}
              onChange={(event) => {
                onChange({ ...value, min: dateBoundary(event.target.value, 'min', displayTimeZone) });
              }}
            />
          </FilterMenuField>
          <FilterMenuField group={collectedLabel} label={t({ en: 'Max:', es: 'Máx.:', fr: 'Max :' })}>
            <input
              className="bg-popover text-foreground pointer-events-auto rounded-sm border-b pb-0.5"
              data-testid={`${testIdPrefix}-collected-max`}
              type="date"
              value={value.max ? formatISODate(value.max) : ''}
              onChange={(event) => {
                onChange({ ...value, max: dateBoundary(event.target.value, 'max', displayTimeZone) });
              }}
            />
          </FilterMenuField>
        </React.Fragment>
      )}
    </React.Fragment>
  );
};
