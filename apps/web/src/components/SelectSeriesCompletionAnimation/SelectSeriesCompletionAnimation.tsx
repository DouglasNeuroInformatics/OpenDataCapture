import { Select } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { $SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';

/** The value standing in for the inherit option, since a Select cannot hold null. */
const INHERIT_VALUE = 'inherit';

/**
 * The inherit option is one prop, not three, and comes with a value that may be null: a caller with
 * nothing to defer to cannot offer the option, label it without handling it, or hold no choice at
 * all, because none of those states can be written.
 */
type SelectSeriesCompletionAnimationProps = {
  /** Classes for the trigger, so a caller can widen it to the row it sits in. */
  className?: string;
  /** Identifies this select, and each of its options, to the e2e suite. */
  'data-testid': string;
  /** Whether the reader may change the setting at all; a read-only page passes true. */
  disabled?: boolean;
  onSelect: (animation: SeriesCompletionAnimation) => void;
} & (
  | {
      /** Offers an option that defers to the instance-wide setting, labelled and handled together. */
      inherit: { label: string; onSelect: () => void };
      value: null | SeriesCompletionAnimation;
    }
  | { inherit?: never; value: SeriesCompletionAnimation }
);

export const SelectSeriesCompletionAnimation = ({
  className = 'w-60 shrink-0',
  'data-testid': testId,
  disabled,
  inherit,
  onSelect,
  value
}: SelectSeriesCompletionAnimationProps) => {
  const { t } = useTranslation();

  const animationLabels: { [K in SeriesCompletionAnimation]: string } = {
    balloons: t({ en: 'Balloons', es: 'Globos', fr: 'Ballons' }),
    confetti: t({ en: 'Confetti', es: 'Confeti', fr: 'Confettis' }),
    fireworks: t({ en: 'Fireworks', es: 'Fuegos artificiales', fr: "Feux d'artifice" }),
    none: t({ en: 'None', es: 'Ninguna', fr: 'Aucune' }),
    ripple: t({ en: 'Ripple', es: 'Ondas', fr: 'Ondulation' }),
    stars: t({ en: 'Stars', es: 'Estrellas', fr: 'Étoiles' })
  };

  return (
    <Select
      disabled={disabled}
      value={value ?? INHERIT_VALUE}
      onValueChange={(selected) => {
        if (inherit && selected === INHERIT_VALUE) {
          inherit.onSelect();
          return;
        }
        onSelect($SeriesCompletionAnimation.parse(selected));
      }}
    >
      <Select.Trigger className={className} data-testid={testId}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Group>
          {inherit && (
            <Select.Item data-testid={`${testId}-option-inherit`} value={INHERIT_VALUE}>
              {inherit.label}
            </Select.Item>
          )}
          {$SeriesCompletionAnimation.options.map((animation) => (
            <Select.Item data-testid={`${testId}-option-${animation}`} key={animation} value={animation}>
              {animationLabels[animation]}
            </Select.Item>
          ))}
        </Select.Group>
      </Select.Content>
    </Select>
  );
};
