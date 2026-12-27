import { useContext } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, render, screen } from '@testing-library/react';
import { MotionConfigContext } from 'motion/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { RootProvider } from '../RootProvider';

const MotionProbe = () => {
  const { reducedMotion } = useContext(MotionConfigContext);
  return <div data-reduced-motion={reducedMotion} data-testid="motion-probe" />;
};

describe('RootProvider', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(cleanup);

  it('should have the app follow the reduced-motion setting of the operating system', () => {
    render(
      <RootProvider>
        <MotionProbe />
      </RootProvider>
    );
    expect(screen.getByTestId('motion-probe').getAttribute('data-reduced-motion')).toBe('user');
  });
});
