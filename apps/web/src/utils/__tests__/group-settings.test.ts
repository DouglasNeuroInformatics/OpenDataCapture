import { describe, expect, it } from 'vitest';

import { changedGroupSettings } from '../group-settings';

const SEEDED = {
  defaultIdentificationMethod: 'CUSTOM_ID',
  idValidationRegex: '^[0-9]+$',
  idValidationRegexErrorMessage: { en: 'Digits only', fr: 'Chiffres seulement' },
  minimumAge: 18,
  subjectIdDisplayLength: 6
} as const;

describe('changedGroupSettings', () => {
  it('should name no settings when the form submits what it was seeded with, so an unchanged form leaves them alone', () => {
    expect(changedGroupSettings({ ...SEEDED }, SEEDED)).toBeUndefined();
  });

  it('should name only the identification method when only it was changed, so another manager’s other settings survive', () => {
    expect(changedGroupSettings({ ...SEEDED, defaultIdentificationMethod: 'PERSONAL_INFO' }, SEEDED)).toEqual({
      defaultIdentificationMethod: 'PERSONAL_INFO'
    });
  });

  it('should name a validation pattern that was changed', () => {
    expect(changedGroupSettings({ ...SEEDED, idValidationRegex: '^[A-Z]+$' }, SEEDED)).toEqual({
      idValidationRegex: '^[A-Z]+$'
    });
  });

  it('should record a cleared validation pattern as null, so the group stops validating subject ids', () => {
    expect(changedGroupSettings({ ...SEEDED, idValidationRegex: undefined }, SEEDED)).toEqual({
      idValidationRegex: null
    });
  });

  it('should name a validation message whose languages differ, which is compared as a whole', () => {
    const idValidationRegexErrorMessage = { en: 'Digits only', fr: 'Chiffres uniquement' };
    expect(changedGroupSettings({ ...SEEDED, idValidationRegexErrorMessage }, SEEDED)).toEqual({
      idValidationRegexErrorMessage
    });
  });

  it('should name a minimum age that was cleared, so withdrawing the limit is not read as leaving it alone', () => {
    expect(changedGroupSettings({ ...SEEDED, minimumAge: null }, SEEDED)).toEqual({ minimumAge: null });
  });

  it('should name a display length that was changed', () => {
    expect(changedGroupSettings({ ...SEEDED, subjectIdDisplayLength: 4 }, SEEDED)).toEqual({
      subjectIdDisplayLength: 4
    });
  });

  it('should name a completion animation that was changed', () => {
    expect(changedGroupSettings({ ...SEEDED, seriesCompletionAnimation: 'none' }, SEEDED)).toEqual({
      seriesCompletionAnimation: 'none'
    });
  });

  it('should record a withdrawn completion animation as null, which puts the group back on the instance-wide one', () => {
    const seeded = { ...SEEDED, seriesCompletionAnimation: 'stars' } as const;
    expect(changedGroupSettings({ ...seeded, seriesCompletionAnimation: undefined }, seeded)).toEqual({
      seriesCompletionAnimation: null
    });
  });

  it('should name a session instrument that was chosen', () => {
    expect(changedGroupSettings({ ...SEEDED, sessionInstrumentId: 'form-1' }, SEEDED)).toEqual({
      sessionInstrumentId: 'form-1'
    });
  });

  it('should record a withdrawn session instrument as null, so the group stops requiring it', () => {
    const seeded = { ...SEEDED, sessionInstrumentId: 'form-1' };
    expect(changedGroupSettings({ ...seeded, sessionInstrumentId: null }, seeded)).toEqual({
      sessionInstrumentId: null
    });
  });

  it('should read a setting the group never had, which submits as null, as unchanged', () => {
    const seeded = { ...SEEDED, idValidationRegex: undefined, minimumAge: undefined };
    expect(changedGroupSettings({ ...seeded, idValidationRegex: null, minimumAge: null }, seeded)).toBeUndefined();
  });

  it('should record a setting the user cleared as an explicit null, which an absent key would not ask the server to clear', () => {
    expect(changedGroupSettings({ ...SEEDED, subjectIdDisplayLength: undefined }, SEEDED)).toEqual({
      subjectIdDisplayLength: null
    });
  });

  it('should record a validation message whose every language was cleared as null, which the form submits as a message holding nothing', () => {
    expect(
      changedGroupSettings({ ...SEEDED, idValidationRegexErrorMessage: { en: undefined, fr: undefined } }, SEEDED)
    ).toEqual({ idValidationRegexErrorMessage: null });
  });

  it('should record a validation message submitted as absent as null, which clears it as surely as one holding nothing', () => {
    expect(changedGroupSettings({ ...SEEDED, idValidationRegexErrorMessage: undefined }, SEEDED)).toEqual({
      idValidationRegexErrorMessage: null
    });
  });

  it('should read a message the group never had as unchanged when the form submits it holding nothing', () => {
    const seeded = { ...SEEDED, idValidationRegexErrorMessage: { en: undefined, fr: undefined } };
    expect(changedGroupSettings({ ...seeded }, seeded)).toBeUndefined();
  });

  it('should name every setting that was changed at once', () => {
    expect(changedGroupSettings({ ...SEEDED, minimumAge: 21, subjectIdDisplayLength: 4 }, SEEDED)).toEqual({
      minimumAge: 21,
      subjectIdDisplayLength: 4
    });
  });
});
