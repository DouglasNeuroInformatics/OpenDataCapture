import { bilingualFormInstrument, unilingualFormInstrument } from '@opendatacapture/instrument-stubs/forms';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';

import {
  $$BaseInstrument,
  $$InstrumentUIOption,
  $$OwnKeyRecord,
  $$ScalarInstrument,
  $InstrumentDetails,
  $InstrumentKind,
  $InstrumentLanguage
} from '../instrument.base.js';

describe('$InstrumentKind', () => {
  it('should accept the FORM and INTERACTIVE kinds', () => {
    expect($InstrumentKind.safeParse('FORM').success).toBe(true);
    expect($InstrumentKind.safeParse('INTERACTIVE').success).toBe(true);
  });
});

describe('$InstrumentLanguage', () => {
  it('should accept one language or a non-empty list of distinct languages, and reject an empty or repeating list', () => {
    expect($InstrumentLanguage.safeParse('en').success).toBe(true);
    expect($InstrumentLanguage.safeParse('fr').success).toBe(true);
    expect($InstrumentLanguage.safeParse([]).success).toBe(false);
    expect($InstrumentLanguage.safeParse(['en']).success).toBe(true);
    expect($InstrumentLanguage.safeParse(['fr']).success).toBe(true);
    expect($InstrumentLanguage.safeParse(['en', 'fr']).success).toBe(true);
    expect($InstrumentLanguage.safeParse(['en', 'fr', 'en']).success).toBe(false);
  });
});

describe('$$InstrumentUIOption', () => {
  const num = -1;
  const obj = Object.freeze({ en: num, fr: num });

  it('should handle the language "en" successfully', () => {
    expect($$InstrumentUIOption(z.number(), 'en').parse(num)).toBe(num);
    expect(() => $$InstrumentUIOption(z.string(), 'en').parse(num)).toThrow('expected string, received number');
    expect(() => $$InstrumentUIOption(z.number(), 'en').parse(obj)).toThrow('expected number, received object');
  });

  it('should handle the language "fr" successfully', () => {
    expect($$InstrumentUIOption(z.number(), 'fr').parse(num)).toBe(num);
    expect(() => $$InstrumentUIOption(z.string(), 'fr').parse(num)).toThrow('expected string, received number');
    expect(() => $$InstrumentUIOption(z.number(), 'fr').parse(obj)).toThrow('expected number, received object');
  });

  it('should handle the language ["en", "fr"] successfully', () => {
    expect($$InstrumentUIOption(z.number(), ['en', 'fr']).parse(obj)).toEqual(obj);
    expect(() => $$InstrumentUIOption(z.string(), ['en', 'fr']).parse(obj)).toThrow('expected string, received number');
    expect(() => $$InstrumentUIOption(z.number(), ['en', 'fr']).parse(num)).toThrow('expected object, received number');
  });
  it('should handle the language ["en", "fr", "fr] successfully', () => {
    expect(() => $$InstrumentUIOption(z.string(), ['en', 'fr', 'fr']).parse(obj)).toThrow(
      'Array of languages must contain only unique values: en, fr, fr'
    );
    expect(() => $$InstrumentUIOption(z.number(), ['en', 'fr', 'fr']).parse(num)).toThrow(
      'Array of languages must contain only unique values: en, fr, fr'
    );
  });
  it('should handle the language ["en"] successfully', () => {
    expect($$InstrumentUIOption(z.number(), ['en']).parse(obj)).toEqual({ en: num });
    expect(() => $$InstrumentUIOption(z.string(), ['en']).parse(obj)).toThrow('expected string, received number');
    expect(() => $$InstrumentUIOption(z.number(), ['en']).parse(num)).toThrow('expected object, received number');
  });
  it('should handle the language ["fr"] successfully', () => {
    expect($$InstrumentUIOption(z.number(), ['fr']).parse(obj)).toEqual({ fr: num });
    expect(() => $$InstrumentUIOption(z.string(), ['fr']).parse(obj)).toThrow('expected string, received number');
    expect(() => $$InstrumentUIOption(z.number(), ['fr']).parse(num)).toThrow('expected object, received number');
  });
});

describe('$$BaseInstrument', () => {
  it('should reject the language and tags when given a language outside its declared type, so an untyped caller fails closed', () => {
    const result = $$BaseInstrument(0 as never).safeParse(unilingualFormInstrument.instance);
    expect(result.error?.issues.map(({ path }) => path[0])).toEqual(expect.arrayContaining(['language', 'tags']));
  });
});

describe('$InstrumentDetails', () => {
  it('should handle unilingual details', () => {
    expect($InstrumentDetails.safeParse(unilingualFormInstrument.instance.details).success).toBe(true);
  });
  it('should handle multilingual details', () => {
    expect($InstrumentDetails.safeParse(bilingualFormInstrument.instance.details).success).toBe(true);
  });
});

// Every name on Object.prototype is read back from it wherever a value is looked up by name.
const INHERITED_NAMES = ['constructor', 'toString', '__proto__'];

describe('$$ScalarInstrument', () => {
  it('should narrow the language field to a single literal when specialized to that language', () => {
    expect($$ScalarInstrument('en').safeParse(unilingualFormInstrument.instance).success).toBe(true);
    expect($$ScalarInstrument('fr').safeParse(unilingualFormInstrument.instance).success).toBe(false);
  });
  it('should narrow the language field to a literal array when specialized to those languages', () => {
    expect($$ScalarInstrument(['en', 'fr']).safeParse(bilingualFormInstrument.instance).success).toBe(true);
    expect($$ScalarInstrument(['en', 'fr']).safeParse(unilingualFormInstrument.instance).success).toBe(false);
  });
  it.each([
    [
      'English',
      unilingualFormInstrument.instance,
      unilingualFormInstrument.instance.measures?.hasNegativeFavoriteNumber
    ],
    [
      'English and French',
      bilingualFormInstrument.instance,
      { kind: 'computed', label: { en: 'Is Negative', fr: 'Est négatif' }, value: () => false }
    ]
  ])(
    "should keep a computed measure's visibility when specialized to %s, which is how each published JSON Schema is built",
    (_, instance, measure) => {
      const result = $$ScalarInstrument(instance.language).safeParse({
        ...instance,
        measures: { isNegative: { ...measure, visibility: 'hidden' } }
      });
      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('measures.isNegative.visibility', 'hidden');
    }
  );

  describe('measures', () => {
    it.each(INHERITED_NAMES)('should refuse a measure named %s, naming it', (name) => {
      const result = $$ScalarInstrument().safeParse({
        ...unilingualFormInstrument.instance,
        measures: { [name]: unilingualFormInstrument.instance.measures?.favoriteNumber }
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toMatchObject([{ path: ['measures', name] }]);
    });
  });
});

describe('$$OwnKeyRecord', () => {
  const $Record = $$OwnKeyRecord(z.number());

  it('should parse a record whose keys are its own names', () => {
    expect($Record.parse({ a: 1, toStringValue: 2 })).toStrictEqual({ a: 1, toStringValue: 2 });
  });

  it.each(INHERITED_NAMES)('should refuse the inherited name %s, with an error that names it', (name) => {
    const result = $Record.safeParse(JSON.parse(`{"${name}": 1, "other": 2}`));
    expect(result.success).toBe(false);
    expect(result.error?.issues).toMatchObject([
      { code: 'custom', message: expect.stringContaining(`'${name}'`), path: [name] }
    ]);
  });

  it('should still report a value that is not an object as an invalid record', () => {
    const result = $Record.safeParse('fields');
    expect(result.success).toBe(false);
    expect(result.error?.issues).toMatchObject([{ code: 'invalid_type', expected: 'record' }]);
  });
});
