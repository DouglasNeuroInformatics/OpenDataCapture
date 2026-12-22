import { describe, expect, it } from 'vitest';

import { render } from '../entry-server';

describe('render', () => {
  it('should render the landing page for a visitor who arrives without an assignment link', () => {
    const { html } = render({ activeLanguages: ['en', 'fr'], kind: 'landing', language: 'en' });
    expect(html).toContain('data-testid="gateway-landing"');
    expect(html).toContain('Welcome');
    expect(html).toContain('open the secure link you were sent');
  });

  it('should render in the language it is given rather than the one the previous request left on the shared translator', () => {
    const { html } = render({ activeLanguages: ['en', 'fr'], kind: 'landing', language: 'fr' });
    expect(html).toContain('Bienvenue');
  });

  it('should tell a patient who reopens a completed assignment that their answers were received', () => {
    const { html } = render({
      activeLanguages: ['en', 'fr'],
      kind: 'unavailable',
      language: 'en',
      reason: 'ASSIGNMENT_COMPLETED'
    });
    expect(html).toContain('data-testid="gateway-unavailable"');
    expect(html).toContain('You have already completed this questionnaire. Your answers were received.');
  });

  it('should tell a patient whose link is not active what to do, in the language it is given', () => {
    const { html } = render({
      activeLanguages: ['en', 'fr'],
      kind: 'unavailable',
      language: 'fr',
      reason: 'ASSIGNMENT_NOT_FOUND'
    });
    expect(html).toContain('Lien inactif');
    expect(html).toContain('communiquez avec la personne qui vous a envoyé ce lien');
  });

  it('should not show the landing page to a patient who opened an assignment link', () => {
    const { html } = render({
      activeLanguages: ['en', 'fr'],
      id: 'assignment-1',
      kind: 'assignment',
      language: 'en',
      target: { bundle: 'export default {}', id: 'instrument-1', kind: 'FORM' },
      token: 'token'
    });
    expect(html).not.toContain('data-testid="gateway-landing"');
  });

  it('should render an assignment in the language it is given, so the first paint is not swapped after hydration', () => {
    const { html } = render({
      activeLanguages: ['en', 'fr'],
      id: 'assignment-1',
      kind: 'assignment',
      language: 'fr',
      target: { bundle: 'export default {}', id: 'instrument-1', kind: 'FORM' },
      token: 'token'
    });
    expect(html).toContain('Aperçu');
  });
});
