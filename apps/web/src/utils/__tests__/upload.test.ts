import { unilingualFormInstrument } from '@opendatacapture/instrument-stubs/forms';
import type { AnyUnilingualFormInstrument, Json } from '@opendatacapture/runtime-core';
import type { Group } from '@opendatacapture/schemas/group';
import { unparse } from 'papaparse';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z as z3 } from 'zod/v3';
import { z as z4 } from 'zod/v4';

import {
  createUploadTemplateCSV,
  findRepeatedRowIndexes,
  processInstrumentCSV,
  reformatInstrumentData,
  serializeUploadRecords,
  UploadError,
  Zod3,
  Zod4
} from '../upload';

const baseInstrument: AnyUnilingualFormInstrument = {
  ...unilingualFormInstrument.instance,
  content: {},
  measures: null
};

/** Accepts schemas the instrument type forbids, since rejecting those at runtime is part of the contract. */
function instrumentWith(validationSchema: z3.ZodTypeAny | z4.ZodType): AnyUnilingualFormInstrument {
  return Object.assign({ ...baseInstrument }, { validationSchema });
}

function csvFile(rows: string[][]) {
  return new File([unparse(rows)], 'data.csv', { type: 'text/csv' });
}

function uploadErrorOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    if (error instanceof UploadError) {
      return error.description;
    }
    throw error;
  }
  throw new Error('Expected an UploadError to be thrown');
}

function expectRejection(promise: Promise<unknown>, en: string, es?: string) {
  return expect(promise).rejects.toMatchObject({ description: es === undefined ? { en } : { en, es } });
}

/** A numeric enum as TypeScript compiles it: every value is also mapped back to its name. */
const Severity = { 0: 'Mild', 1: 'Severe', Mild: 0, Severe: 1 } as const;

let consoleError: ReturnType<typeof vi.spyOn>;

describe('Zod3', () => {
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  describe('getZodTypeName', () => {
    it('should parse basic string type', () => {
      const result = Zod3.getZodTypeName(z3.string());
      expect(result).toMatchObject({
        isOptional: false,
        typeName: 'ZodString'
      });
    });

    it('should parse optional string type', () => {
      const result = Zod3.getZodTypeName(z3.string().optional());
      expect(result).toMatchObject({
        isOptional: true,
        typeName: 'ZodString'
      });
    });

    it.each([
      ['before', z3.string().optional().refine(Boolean)],
      ['after', z3.string().refine(Boolean).optional()]
    ])('should keep a refined field optional when it is made optional %s the refinement', (_, schema) => {
      expect(Zod3.getZodTypeName(schema)).toStrictEqual({ isOptional: true, typeName: 'ZodString' });
    });

    it('should parse enum type', () => {
      const result = Zod3.getZodTypeName(z3.enum(['foo', 'bar', 'baz']));
      expect(result).toMatchObject({
        enumValues: ['foo', 'bar', 'baz'],
        isOptional: false,
        typeName: 'ZodEnum'
      });
    });

    it('should parse array of objects', () => {
      const result = Zod3.getZodTypeName(z3.array(z3.object({ age: z3.number(), name: z3.string() })));
      expect(result).toMatchObject({
        isOptional: false,
        multiKeys: ['age', 'name'],
        multiValues: [{ typeName: 'ZodNumber' }, { typeName: 'ZodString' }],
        typeName: 'ZodArray'
      });
    });

    it('should carry optionality into an array of objects', () => {
      expect(Zod3.getZodTypeName(z3.array(z3.object({ name: z3.string() })).optional())).toMatchObject({
        isOptional: true,
        multiKeys: ['name'],
        typeName: 'ZodArray'
      });
    });

    it('should parse set type', () => {
      const result = Zod3.getZodTypeName(z3.set(z3.enum(['a', 'b', 'c'])));
      expect(result).toMatchObject({
        enumValues: ['a', 'b', 'c'],
        isOptional: false,
        typeName: 'ZodSet'
      });
    });

    it('should read a literal as its one allowed value', () => {
      expect(Zod3.getZodTypeName(z3.literal(7))).toStrictEqual({
        enumValues: [7],
        isOptional: false,
        typeName: 'ZodLiteral'
      });
    });

    it('should read a union of literals as its allowed values, keeping their types', () => {
      expect(
        Zod3.getZodTypeName(z3.union([z3.literal(0), z3.literal('n/a'), z3.literal(true)]).optional())
      ).toStrictEqual({ enumValues: [0, 'n/a', true], isOptional: true, typeName: 'ZodUnion' });
    });

    it('should read the values of a numeric native enum without its reverse mappings', () => {
      expect(Zod3.getZodTypeName(z3.nativeEnum(Severity))).toStrictEqual({
        enumValues: [0, 1],
        isOptional: false,
        typeName: 'ZodNativeEnum'
      });
    });

    it('should read the values of a string native enum', () => {
      expect(Zod3.getZodTypeName(z3.nativeEnum({ Left: 'left', Right: 'right' }))).toMatchObject({
        enumValues: ['left', 'right']
      });
    });

    it('should reject a union with a member that is not a literal, since a cell could not say which member it is', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.union([z3.literal(1), z3.string()])))).toStrictEqual({
        en: 'Unsupported Zod union: every member must be a literal value',
        es: 'Unión de Zod no compatible: cada miembro debe ser un valor literal',
        fr: 'Union Zod non prise en charge : chaque membre doit être une valeur littérale'
      });
    });

    it('should reject a union with a member of a type it does not know', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.union([z3.literal(1), z3.null()])))).toMatchObject({
        en: 'Unsupported Zod union: every member must be a literal value'
      });
    });

    it('should reject a literal that a cell cannot express', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.literal(null)))).toStrictEqual({
        en: "Unsupported literal value 'null' of type 'object'",
        es: "Valor literal no compatible 'null' de tipo 'object'",
        fr: "Valeur littérale non prise en charge 'null' de type 'object'"
      });
    });

    it('should read a record keyed by an enum as its keys and the type of its values', () => {
      const schema = z3.record(z3.enum(['monday', 'friday']), z3.union([z3.literal(1), z3.literal(2)]));
      expect(Zod3.getZodTypeName(schema)).toStrictEqual({
        isOptional: false,
        recordKeys: ['monday', 'friday'],
        recordValue: { enumValues: [1, 2], isOptional: false, typeName: 'ZodUnion' },
        typeName: 'ZodRecord'
      });
    });

    it('should read a record keyed by any string as having no fixed keys', () => {
      expect(Zod3.getZodTypeName(z3.record(z3.number()).optional())).toStrictEqual({
        isOptional: true,
        recordKeys: null,
        recordValue: { isOptional: false, typeName: 'ZodNumber' },
        typeName: 'ZodRecord'
      });
    });

    it('should reject a record whose keys are neither an enum nor strings', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.record(z3.number(), z3.number())))).toStrictEqual({
        en: 'Unsupported Zod record: keys must be an enum or strings',
        es: 'Registro de Zod no compatible: las claves deben ser un enum o cadenas',
        fr: 'Enregistrement Zod non pris en charge : les clés doivent être un enum ou des chaînes'
      });
    });

    it('should reject a record whose keys are of a type it does not know', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.record(z3.symbol(), z3.number())))).toMatchObject({
        en: 'Unsupported Zod record: keys must be an enum or strings'
      });
    });

    it('should reject a record whose values could contain the separators of a RECORD cell', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.record(z3.string())))).toStrictEqual({
        en: "Unsupported Zod record: values must be numbers or fixed choices, not 'ZodString'",
        es: "Registro de Zod no compatible: los valores deben ser números u opciones fijas, no 'ZodString'",
        fr: "Enregistrement Zod non pris en charge : les valeurs doivent être des nombres ou des choix fixes, pas 'ZodString'"
      });
    });

    it('should parse a set of free-form values without enum values', () => {
      expect(Zod3.getZodTypeName(z3.set(z3.string()))).toStrictEqual({ isOptional: false, typeName: 'ZodSet' });
    });

    it('should parse an array of primitives without record keys', () => {
      expect(Zod3.getZodTypeName(z3.array(z3.string()))).toStrictEqual({ isOptional: false, typeName: 'ZodArray' });
    });

    it('should name the type of a schema that cannot be represented in a CSV', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.tuple([z3.string()])))).toStrictEqual({
        en: "Unsupported Zod type 'ZodTuple'",
        es: "Tipo de Zod no compatible 'ZodTuple'",
        fr: "Type Zod non pris en charge 'ZodTuple'"
      });
    });

    it('should reject a field that is not a Zod schema without naming a type', () => {
      const notASchema = Object.assign(z3.string(), { _def: {} });
      expect(uploadErrorOf(() => Zod3.getZodTypeName(notASchema))).toMatchObject({
        en: "Unsupported Zod type 'undefined'"
      });
    });

    it('should reject a set whose value type cannot be represented in a CSV', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.set(z3.tuple([z3.string()]))))).toMatchObject({
        en: 'Invalid inner type: ZodSet value type must have a valid type definition'
      });
    });

    it('should name the type of a field in an array of objects that cannot be represented in a CSV', () => {
      expect(
        uploadErrorOf(() => Zod3.getZodTypeName(z3.array(z3.object({ a: z3.tuple([z3.string()]) }))))
      ).toMatchObject({ en: "Unsupported Zod type 'ZodTuple'" });
    });

    it('should reject an array of objects without any fields', () => {
      expect(uploadErrorOf(() => Zod3.getZodTypeName(z3.array(z3.object({}))))).toMatchObject({
        en: 'Failure to interpret Zod Object or Array'
      });
    });
  });

  describe('generateSampleData', () => {
    it.each([
      ['ZodBoolean', 'true/false'],
      ['ZodDate', 'yyyy-mm-dd'],
      ['ZodNumber', 'number'],
      ['ZodString', 'string']
    ] as const)('should describe a %s column as %s', (typeName, sample) => {
      expect(Zod3.generateSampleData({ isOptional: false, typeName })).toBe(sample);
    });

    it('should mark an optional column as optional', () => {
      expect(Zod3.generateSampleData({ isOptional: true, typeName: 'ZodNumber' })).toBe('number (optional)');
    });

    it('should list the allowed values of a set of enum values', () => {
      expect(Zod3.generateSampleData({ enumValues: ['a', 'b'], isOptional: false, typeName: 'ZodSet' })).toBe(
        'SET(a/b, ...)'
      );
    });

    it('should show a generic example for a set of free-form values', () => {
      expect(Zod3.generateSampleData({ isOptional: true, typeName: 'ZodSet' })).toBe('SET(a,b,c) (optional)');
    });

    it('should wrap a failure to format set values in an upload error', () => {
      const enumValues = Object.assign(['a'], {
        join(): never {
          throw new Error('join failed');
        }
      });
      expect(
        uploadErrorOf(() => Zod3.generateSampleData({ enumValues, isOptional: false, typeName: 'ZodSet' }))
      ).toEqual({
        en: 'Failed to generate sample data for ZodSet',
        es: 'Error al generar datos de ejemplo para ZodSet',
        fr: "Échec de la génération de données d'exemple pour ZodSet"
      });
    });

    it('should list the allowed values of an enum', () => {
      expect(Zod3.generateSampleData({ enumValues: ['yes', 'no'], isOptional: false, typeName: 'ZodEnum' })).toBe(
        'yes/no'
      );
    });

    it.each([
      ['a literal', z3.literal('only'), 'only'],
      ['a union of literals', z3.union([z3.literal(0), z3.literal(1), z3.literal(2)]), '0/1/2'],
      ['a native enum', z3.nativeEnum(Severity), '0/1'],
      ['an optional union of literals', z3.union([z3.literal(0), z3.literal(1)]).optional(), '0/1 (optional)']
    ])('should list the allowed values of %s', (_, schema, sample) => {
      expect(Zod3.generateSampleData(Zod3.getZodTypeName(schema))).toBe(sample);
    });

    it('should show every key of a record keyed by an enum with the sample of its values', () => {
      const schema = z3.record(z3.enum(['monday', 'friday']), z3.union([z3.literal(1), z3.literal(2)]));
      expect(Zod3.generateSampleData(Zod3.getZodTypeName(schema))).toBe('RECORD(monday: 1/2, friday: 1/2)');
    });

    it('should show a generic key for a record keyed by any string', () => {
      expect(Zod3.generateSampleData(Zod3.getZodTypeName(z3.record(z3.number()).optional()))).toBe(
        'RECORD(key: number, ...) (optional)'
      );
    });

    it('should describe every field of a record array, separated by commas', () => {
      const result = Zod3.getZodTypeName(z3.array(z3.object({ age: z3.number(), name: z3.string().optional() })));
      expect(Zod3.generateSampleData(result)).toBe('RECORD_ARRAY( age:number,name:string (optional);)');
    });

    it('should name the cause when a record array has no fields', () => {
      expect(uploadErrorOf(() => Zod3.generateSampleData({ isOptional: false, typeName: 'ZodObject' }))).toEqual({
        en: 'Invalid record array error: Record array is empty or does not exist',
        es: 'Error de arreglo de registros no válido: El arreglo de registros está vacío o no existe',
        fr: "Erreur de tableau d'enregistrements invalide : Le tableau d'enregistrements est vide ou n'existe pas"
      });
    });

    it('should report an unexpected failure in a record array without a cause', () => {
      const multiValues = new Array<Zod3.ZodTypeNameResult>(1);
      expect(
        uploadErrorOf(() => {
          return Zod3.generateSampleData({ isOptional: false, multiKeys: ['a'], multiValues, typeName: 'ZodArray' });
        })
      ).toEqual({
        en: 'Invalid record array error',
        es: 'Error de arreglo de registros no válido',
        fr: "Erreur de tableau d'enregistrements invalide"
      });
    });

    it.each([
      ['refined', z3.number().refine(Boolean)],
      ['transformed', z3.number().transform(String)],
      ['preprocessed', z3.preprocess(Number, z3.number())]
    ])('should describe a %s field by the type a cell is read as', (_, schema) => {
      expect(Zod3.generateSampleData(Zod3.getZodTypeName(schema))).toBe('number');
    });

    it('should describe a refined field of a record array', () => {
      const result = Zod3.getZodTypeName(z3.array(z3.object({ age: z3.number().refine(Boolean) })));
      expect(Zod3.generateSampleData(result)).toBe('RECORD_ARRAY( age:number;)');
    });
  });

  describe('createUploadTemplateCSV', () => {
    const expectedContent = unparse([
      ['subjectID', 'date', 'favoriteNumber', 'reasonFavoriteNumberIsNegative'],
      ['string', 'yyyy-mm-dd', 'number', 'string (optional)']
    ]);

    it('should list the internal columns, then every field with sample data', () => {
      expect(createUploadTemplateCSV(baseInstrument)).toStrictEqual({
        content: expectedContent,
        filename: 'UNILINGUAL_FORM_1_template.csv'
      });
    });

    it('should read the fields of a refined object schema', () => {
      const schema = z3
        .object({ favoriteNumber: z3.number(), reasonFavoriteNumberIsNegative: z3.string().optional() })
        .refine(Boolean);
      expect(createUploadTemplateCSV(instrumentWith(schema)).content).toBe(expectedContent);
    });

    it('should reject a schema that is not an object', () => {
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(z3.string())))).toMatchObject({
        en: 'Validation schema for this instrument is invalid'
      });
    });

    it('should reject a refined schema that is not an object', () => {
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(z3.string().refine(Boolean))))).toMatchObject({
        en: 'Validation schema for this instrument is invalid'
      });
    });

    it('should name the column and type of a field that cannot be represented in a CSV', () => {
      const schema = z3.object({ pair: z3.tuple([z3.string()]), score: z3.number() });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(schema)))).toStrictEqual({
        en: "Unsupported Zod type 'ZodTuple' at column name: 'pair'",
        es: "Tipo de Zod no compatible 'ZodTuple' en la columna: 'pair'",
        fr: "Type Zod non pris en charge 'ZodTuple' au nom de colonne : 'pair'"
      });
    });

    it('should locate an error only in the languages it was written in', () => {
      const unreadable = Object.defineProperty(z3.string(), '_def', {
        get(): never {
          throw new UploadError({ en: 'Unreadable field' });
        }
      });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(z3.object({ unreadable }))))).toStrictEqual({
        en: "Unreadable field at column name: 'unreadable'"
      });
    });

    it('should give the cause of a record array error in English where it has no Spanish text', () => {
      const options = Object.assign(['a'] as ['a'], {
        join(): never {
          throw new UploadError({ en: 'Unreadable options', fr: 'Options illisibles' });
        }
      });
      const schema = z3.object({ observations: z3.array(z3.object({ score: z3.enum(options) })) });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(schema)))).toStrictEqual({
        en: "Invalid record array error: Unreadable options at column name: 'observations'",
        es: "Error de arreglo de registros no válido: Unreadable options en la columna: 'observations'",
        fr: "Erreur de tableau d'enregistrements invalide : Options illisibles au nom de colonne : 'observations'"
      });
    });

    it('should not present an unexpected failure as an upload error', () => {
      const failure = new Error('def is unreadable');
      const unreadable = Object.defineProperty(z3.string(), '_def', {
        get(): never {
          throw failure;
        }
      });
      expect(() => createUploadTemplateCSV(instrumentWith(z3.object({ unreadable })))).toThrow(failure);
    });
  });

  describe('processInstrumentCSV', () => {
    const mockInstrument = instrumentWith(
      z3.object({
        notes: z3.string(),
        score: z3.number()
      })
    );

    it('should process valid CSV data', async () => {
      const csvContent = unparse([
        ['subjectID', 'date', 'score', 'notes'],
        ['subject1', '2024-01-01', '85', 'Good performance']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod3.processInstrumentCSV(file, mockInstrument);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        notes: 'Good performance',
        score: 85,
        subjectID: 'subject1'
      });
    });

    it('should reject empty CSV', async () => {
      const file = new File([''], 'data.csv', { type: 'text/csv' });

      await expectRejection(
        Zod3.processInstrumentCSV(file, mockInstrument),
        'CSV does not contain any rows of data',
        'El archivo CSV no contiene ninguna fila de datos'
      );
    });

    it('should handle optional fields', async () => {
      const instrumentWithOptional = instrumentWith(
        z3.object({
          optional: z3.string().optional(),
          required: z3.string()
        })
      );

      const csvContent = unparse([
        ['subjectID', 'date', 'required', 'optional'],
        ['subject1', '2024-01-01', 'value', '']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod3.processInstrumentCSV(file, instrumentWithOptional);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        optional: undefined,
        required: 'value'
      });
    });

    it('should read a missing trailing cell as blank, so a short row is not an error', async () => {
      const instrument = instrumentWith(z3.object({ note: z3.string().optional() }));
      const file = new File(['subjectID,date,note\nsubject1,2024-01-01'], 'data.csv', { type: 'text/csv' });
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([{ note: undefined }]);
    });

    it('should name the column and row of a required cell missing from a short row', async () => {
      const instrument = instrumentWith(z3.object({ score: z3.number() }));
      const file = new File(['subjectID,date,score\nsubject1,2024-01-01'], 'data.csv', { type: 'text/csv' });
      await expectRejection(
        processInstrumentCSV(file, instrument),
        "Invalid number type: '' at column name: 'score' and row number '1'"
      );
    });

    it('should reject rather than hang when a refinement throws', async () => {
      const failure = new Error('refinement failed');
      const refined = z3.string().refine(() => {
        throw failure;
      });
      const file = csvFile([
        ['subjectID', 'date', 'tags'],
        ['subject1', '2024-01-01', 'SET(a)']
      ]);
      await expect(processInstrumentCSV(file, instrumentWith(z3.object({ tags: z3.set(refined) })))).rejects.toBe(
        failure
      );
    });

    it('should reject rather than hang when the file cannot be read', async () => {
      const file = csvFile([['subjectID', 'date', 'score', 'notes']]);
      const failure = new DOMException('The file changed on disk', 'NotReadableError');
      vi.spyOn(file, 'arrayBuffer').mockRejectedValue(failure);
      await expect(processInstrumentCSV(file, mockInstrument)).rejects.toBe(failure);
    });

    it('should process set values', async () => {
      const instrumentWithSet = instrumentWith(
        z3.object({
          tags: z3.set(z3.enum(['tag1', 'tag2', 'tag3']))
        })
      );

      const csvContent = unparse([
        ['subjectID', 'date', 'tags'],
        ['subject1', '2024-01-01', 'SET(tag1,tag2)']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod3.processInstrumentCSV(file, instrumentWithSet);

      expect(result).toHaveLength(1);
      expect(result[0]?.tags).toBeInstanceOf(Set);
      expect(result[0]?.tags).toEqual(new Set(['tag1', 'tag2']));
    });

    it('should convert every supported column type', async () => {
      const instrument = instrumentWith(
        z3.object({
          choice: z3.enum(['a', 'b']),
          done: z3.boolean(),
          when: z3.date()
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'choice', 'done', 'when'],
        ['subject1', '2024-01-01', 'b', 'FALSE', '2024-06-15']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toStrictEqual([
        {
          choice: 'b',
          date: new Date('2024-01-01'),
          done: false,
          subjectID: 'subject1',
          when: new Date('2024-06-15')
        }
      ]);
    });

    it('should read the fields of a refined object schema', async () => {
      const instrument = instrumentWith(z3.object({ score: z3.number() }).refine(Boolean));
      const file = csvFile([
        ['subjectID', 'date', 'score'],
        ['subject1', '2024-01-01', '7']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([{ score: 7 }]);
    });

    it('should reject a refined schema that is not an object', async () => {
      const file = csvFile([['subjectID'], ['subject1']]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z3.string().refine(Boolean))),
        'Invalid instrument schema'
      );
    });

    it('should reject a CSV with headers but no rows of data', async () => {
      const file = csvFile([['subjectID', 'date', 'score', 'notes']]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'CSV does not contain any rows of data',
        'El archivo CSV no contiene ninguna fila de datos'
      );
    });

    it('should name the invisible character hidden in the first subject ID', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes'],
        ['\u200bsubject1', '2024-01-01', '85', 'Good']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Subject ID at row 1 contains non-visible characters (U+200B)',
        'El identificador del sujeto en la fila 1 contiene caracteres no visibles (U+200B)'
      );
    });

    it('should name the invisible character hidden in the first date', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes'],
        ['subject1', '2024-01-01\u200b', '85', 'Good']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Date at row 1 contains non-visible characters (U+200B)',
        'La fecha en la fila 1 contiene caracteres no visibles (U+200B)'
      );
    });

    it('should name the row and column of an invisible character in any other value', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes'],
        ['subject1', '2024-01-01', '85', 'Good'],
        ['subject2', '2024-01-01', '85', 'Go\u200bod']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        "Value at row 2 and column 'notes' contains non-visible characters (U+200B)",
        "El valor en la fila 2 y la columna 'notes' contiene caracteres no visibles (U+200B)"
      );
    });

    it('should skip the sample data row copied from the template', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes'],
        ['string', 'yyyy-mm-dd', 'number', 'string'],
        ['subject1', '2024-01-01', '85', 'Good']
      ]);
      await expect(processInstrumentCSV(file, mockInstrument)).resolves.toMatchObject([{ subjectID: 'subject1' }]);
    });

    it('should reject a row without a subject ID', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes'],
        ['', '2024-01-01', '85', 'Good']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Schema parsing failed: refer to the browser console for further details',
        'Error al analizar el esquema: consulte la consola del navegador para obtener más detalles'
      );
    });

    it('should reject a column that is not in the template', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes', 'extra'],
        ['subject1', '2024-01-01', '85', 'Good', 'x']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Schema value at column 4 is not defined. Check whether the column was edited or deleted from the original template.',
        'El valor del esquema en la columna 4 no está definido. Compruebe si la columna se modificó o se eliminó de la plantilla original.'
      );
    });

    it('should locate a value that cannot be converted by column and row', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'notes'],
        ['subject1', '2024-01-01', 'abc', 'Good']
      ]);
      await expect(processInstrumentCSV(file, mockInstrument)).rejects.toMatchObject({
        description: {
          en: "Invalid number type: 'abc' at column name: 'score' and row number '1'",
          es: "Tipo de número no válido: 'abc' en la columna: 'score' y el número de fila '1'",
          fr: "Type de nombre invalide : 'abc' au nom de colonne : 'score' et numéro de ligne '1'"
        }
      });
    });

    it.each([
      ['done', 'maybe', z3.boolean(), "Undecipherable boolean type: 'maybe'"],
      ['when', 'someday', z3.date(), "Failed to parse date: 'someday'"],
      ['tags', 'SET()', z3.set(z3.string()), "Failed to extract set value from entry: 'SET()'"],
      ['tags', 'SET( , )', z3.set(z3.string()), 'Empty set is not allowed'],
      ['items', 'RECORD_ARRAY(a)', z3.array(z3.string()), 'Record array keys or values do not exist']
    ])(
      'should reject %s value %j as unconvertible, naming the column and row',
      async (column, value, schema, message) => {
        const file = csvFile([
          ['subjectID', 'date', column],
          ['subject1', '2024-01-01', value]
        ]);
        await expectRejection(
          processInstrumentCSV(file, instrumentWith(z3.object({ [column]: schema }))),
          `${message} at column name: '${column}' and row number '1'`
        );
      }
    );

    it('should import a refined field', async () => {
      const instrument = instrumentWith(
        z3.object({
          items: z3.array(z3.object({ name: z3.string().refine(Boolean) })),
          score: z3.number().refine(Boolean)
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'items', 'score'],
        ['subject1', '2024-01-01', 'RECORD_ARRAY(name:item1;)', '1']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([
        { items: [{ name: 'item1' }], score: 1 }
      ]);
    });

    it('should leave converting a transformed or preprocessed field to the API, so it is not converted twice', async () => {
      const instrument = instrumentWith(
        z3.object({
          doubled: z3.preprocess((value) => Number(value) * 2, z3.number()),
          height: z3.number().transform((inches) => inches * 2.54)
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'doubled', 'height'],
        ['subject1', '2024-01-01', '3', '10']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([{ doubled: 3, height: 10 }]);
    });

    it('should reject a value that fails the refinement of its field', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score'],
        ['subject1', '2024-01-01', '-1']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z3.object({ score: z3.number().refine((n) => n >= 0) }))),
        'Schema parsing failed: refer to the browser console for further details',
        'Error al analizar el esquema: consulte la consola del navegador para obtener más detalles'
      );
    });

    it('should name the type of an unsupported field whose schema cannot be serialized to JSON', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'big'],
        ['subject1', '2024-01-01', '1']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z3.object({ big: z3.literal(1n) }))),
        "Unsupported literal value '1' of type 'bigint' at column name: 'big' and row number '1'"
      );
    });

    it('should convert a cell to the literal it names, with the type the schema declares', async () => {
      const instrument = instrumentWith(
        z3.object({
          putbacks: z3.union([z3.literal(0), z3.literal(1), z3.literal(2), z3.literal(3)]),
          retries: z3.union([z3.literal(0), z3.literal(1)]).optional(),
          severity: z3.nativeEnum(Severity),
          side: z3.literal('left')
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'putbacks', 'retries', 'severity', 'side'],
        ['subject1', '2024-01-01', '2', '', '1', 'left']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toStrictEqual([
        {
          date: new Date('2024-01-01'),
          putbacks: 2,
          retries: undefined,
          severity: 1,
          side: 'left',
          subjectID: 'subject1'
        }
      ]);
    });

    it('should reject a value outside the allowed literals, naming them with the column and row', async () => {
      const instrument = instrumentWith(z3.object({ putbacks: z3.union([z3.literal(0), z3.literal(1)]) }));
      const file = csvFile([
        ['subjectID', 'date', 'putbacks'],
        ['subject1', '2024-01-01', '0'],
        ['subject2', '2024-01-01', '7']
      ]);
      await expect(processInstrumentCSV(file, instrument)).rejects.toMatchObject({
        description: {
          en: "Invalid value '7': expected one of 0/1 at column name: 'putbacks' and row number '2'",
          es: "Valor no válido '7': se esperaba uno de 0/1 en la columna: 'putbacks' y el número de fila '2'",
          fr: "Valeur invalide '7' : une des valeurs 0/1 était attendue au nom de colonne : 'putbacks' et numéro de ligne '2'"
        }
      });
    });

    it('should reject an enum value outside its options by column and row, rather than as a schema failure', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'choice'],
        ['subject1', '2024-01-01', 'c']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z3.object({ choice: z3.enum(['a', 'b']) }))),
        "Invalid value 'c': expected one of a/b at column name: 'choice' and row number '1'"
      );
    });

    it('should fall back to a generic error when a value fails to convert for an unexpected reason', async () => {
      const unreadable = Object.defineProperty(z3.string(), '_def', {
        get(): never {
          throw new Error('def is unreadable');
        }
      });
      const file = csvFile([
        ['subjectID', 'date', 'unreadable'],
        ['subject1', '2024-01-01', '1']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z3.object({ unreadable }))),
        'Could not parse the CSV file',
        'Error al analizar el archivo CSV'
      );
    });

    it('should reject a row the instrument schema does not accept', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score'],
        ['subject1', '2024-01-01', '11']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z3.object({ score: z3.number().max(10) }))),
        'Schema parsing failed: refer to the browser console for further details',
        'Error al analizar el esquema: consulte la consola del navegador para obtener más detalles'
      );
    });

    describe('records', () => {
      const instrument = instrumentWith(
        z3.object({
          ratings: z3.record(z3.enum(['monday', 'friday']), z3.union([z3.literal(1), z3.literal(2), z3.literal(3)]))
        })
      );

      const processRatings = (value: string) => {
        return processInstrumentCSV(
          csvFile([
            ['subjectID', 'date', 'ratings'],
            ['subject1', '2024-01-01', value]
          ]),
          instrument
        );
      };

      it('should convert each value of a record with the type the schema declares', async () => {
        await expect(processRatings('RECORD(monday: 3, friday: 1)')).resolves.toMatchObject([
          { ratings: { friday: 1, monday: 3 } }
        ]);
      });

      it('should accept any key in a record keyed by any string', async () => {
        const file = csvFile([
          ['subjectID', 'date', 'weights'],
          ['subject1', '2024-01-01', 'RECORD(week1: 21.5, week2: 22)']
        ]);
        await expect(
          processInstrumentCSV(file, instrumentWith(z3.object({ weights: z3.record(z3.number()) })))
        ).resolves.toMatchObject([{ weights: { week1: 21.5, week2: 22 } }]);
      });

      it('should reject a key outside the keys of the record, naming them with the column and row', async () => {
        await expect(processRatings('RECORD(monday: 3, sunday: 1)')).rejects.toMatchObject({
          description: {
            en: "Unknown key 'sunday' in RECORD: expected one of monday/friday at column name: 'ratings' and row number '1'",
            es: "Clave desconocida 'sunday' en RECORD: se esperaba una de monday/friday en la columna: 'ratings' y el número de fila '1'",
            fr: "Clé inconnue 'sunday' dans RECORD : une des clés monday/friday était attendue au nom de colonne : 'ratings' et numéro de ligne '1'"
          }
        });
      });

      it('should reject a value outside the options of the record', async () => {
        await expectRejection(
          processRatings('RECORD(monday: 9)'),
          "Invalid value '9': expected one of 1/2/3 at column name: 'ratings' and row number '1'"
        );
      });

      it('should reject a cell that is not written as a RECORD', async () => {
        await expect(processRatings('RECORD(monday: 3')).rejects.toMatchObject({
          description: {
            en: "Syntax error in RECORD declaration: RECORD(monday: 3 at column name: 'ratings' and row number '1'",
            es: "Error de sintaxis en la declaración RECORD: RECORD(monday: 3 en la columna: 'ratings' y el número de fila '1'",
            fr: "Erreur de syntaxe dans la déclaration RECORD : RECORD(monday: 3 au nom de colonne : 'ratings' et numéro de ligne '1'"
          }
        });
      });

      it('should reject a record with no fields', async () => {
        await expectRejection(
          processRatings('RECORD()'),
          "One or more of the record fields was left empty at column name: 'ratings' and row number '1'"
        );
      });
    });

    describe('record arrays', () => {
      const instrument = instrumentWith(
        z3.object({ items: z3.array(z3.object({ name: z3.string(), quantity: z3.number().optional() })) })
      );

      const processItems = (value: string) => {
        return processInstrumentCSV(
          csvFile([
            ['subjectID', 'date', 'items'],
            ['subject1', '2024-01-01', value]
          ]),
          instrument
        );
      };

      it('should convert each record with the type of its field', async () => {
        await expect(processItems('RECORD_ARRAY(name:item1,quantity:5;name:item2,quantity:3;)')).resolves.toMatchObject(
          [
            {
              items: [
                { name: 'item1', quantity: 5 },
                { name: 'item2', quantity: 3 }
              ]
            }
          ]
        );
      });

      it('should leave out a field the record does not mention', async () => {
        await expect(processItems('RECORD_ARRAY(name:item1)')).resolves.toMatchObject([{ items: [{ name: 'item1' }] }]);
      });

      it('should reject a record array missing its closing parenthesis, rather than dropping its last character', async () => {
        await expectRejection(
          processItems('RECORD_ARRAY(name:item1,quantity:12'),
          "Syntax error in RECORD_ARRAY declaration: RECORD_ARRAY(name:item1,quantity:12 at column name: 'items' and row number '1'"
        );
      });

      it('should keep a colon inside a record array value, splitting each field on its first colon only', async () => {
        await expect(processItems('RECORD_ARRAY(name:10:30,quantity:1;)')).resolves.toMatchObject([
          { items: [{ name: '10:30', quantity: 1 }] }
        ]);
      });

      it('should reject a record array field with no colon as a malformed record', async () => {
        await expectRejection(
          processItems('RECORD_ARRAY(name:item1,quantity)'),
          "Malformed record at index 1 at column name: 'items' and row number '1'"
        );
      });

      it('should convert a literal field of a record to the literal it names', async () => {
        const file = csvFile([
          ['subjectID', 'date', 'trials'],
          ['subject1', '2024-01-01', 'RECORD_ARRAY(arena:2;arena:4;)']
        ]);
        const schema = z3.object({
          trials: z3.array(z3.object({ arena: z3.union([z3.literal(1), z3.literal(2), z3.literal(4)]) }))
        });
        await expect(processInstrumentCSV(file, instrumentWith(schema))).resolves.toMatchObject([
          { trials: [{ arena: 2 }, { arena: 4 }] }
        ]);
      });
    });
  });
});

describe('Zod4', () => {
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  describe('generateSampleData', () => {
    it('should generate sample data for string type', () => {
      const result = Zod4.generateSampleData({
        isOptional: false,
        typeName: 'string'
      });
      expect(result).toBe('string');
    });

    it('should generate sample data for optional number type', () => {
      const result = Zod4.generateSampleData({
        isOptional: true,
        typeName: 'number'
      });
      expect(result).toBe('number (optional)');
    });

    it('should generate sample data for enum type', () => {
      const result = Zod4.generateSampleData({
        enumValues: ['option1', 'option2', 'option3'],
        isOptional: false,
        typeName: 'enum'
      });
      expect(result).toBe('option1/option2/option3');
    });

    it('should generate sample data for boolean type', () => {
      const result = Zod4.generateSampleData({
        isOptional: false,
        typeName: 'boolean'
      });
      expect(result).toBe('true/false');
    });

    it('should generate sample data for date type', () => {
      const result = Zod4.generateSampleData({
        isOptional: false,
        typeName: 'date'
      });
      expect(result).toBe('yyyy-mm-dd');
    });

    it('should wrap the sample of the inner type of a set', () => {
      expect(
        Zod4.generateSampleData({
          innerType: { enumValues: ['a', 'b'], isOptional: false, typeName: 'enum' },
          isOptional: true,
          typeName: 'set'
        })
      ).toBe('SET(a/b) (optional)');
    });

    it('should describe every field of a record array, separated by commas', () => {
      expect(
        Zod4.generateSampleData({
          innerType: {
            dimensions: {
              name: { isOptional: false, typeName: 'string' },
              quantity: { isOptional: true, typeName: 'number' }
            },
            isOptional: false,
            typeName: 'object'
          },
          isOptional: false,
          typeName: 'array'
        })
      ).toBe('RECORD_ARRAY(name: string,quantity: number (optional); ...)');
    });

    it('should reject a type name it has no sample for', () => {
      expect(uploadErrorOf(() => Zod4.generateSampleData({ isOptional: false, typeName: 'optional' }))).toEqual({
        en: "Unsupported Zod type 'optional'",
        es: "Tipo de Zod no compatible 'optional'",
        fr: "Type Zod non pris en charge 'optional'"
      });
    });
  });

  describe('createUploadTemplateCSV', () => {
    it('should describe an integer column as a number, since zod 4 integers are number schemas', () => {
      const { content } = createUploadTemplateCSV(instrumentWith(z4.object({ age: z4.int() })));
      expect(content).toBe(
        unparse([
          ['subjectID', 'date', 'age'],
          ['string', 'yyyy-mm-dd', 'number']
        ])
      );
    });

    it('should list the internal columns, then every field with sample data', () => {
      const schema = z4.object({
        count: z4.number().optional(),
        done: z4.boolean(),
        items: z4.array(z4.object({ name: z4.string() })),
        level: z4.enum(['low', 'high']),
        tags: z4.set(z4.string()),
        when: z4.date()
      });
      expect(createUploadTemplateCSV(instrumentWith(schema))).toStrictEqual({
        content: unparse([
          ['subjectID', 'date', 'count', 'done', 'items', 'level', 'tags', 'when'],
          [
            'string',
            'yyyy-mm-dd',
            'number (optional)',
            'true/false',
            'RECORD_ARRAY(name: string; ...)',
            'low/high',
            'SET(string)',
            'yyyy-mm-dd'
          ]
        ]),
        filename: 'UNILINGUAL_FORM_1_template.csv'
      });
    });

    it('should list the allowed values of literal, literal union and native enum fields', () => {
      const schema = z4.object({
        arena: z4.union([z4.literal(1), z4.literal(2), z4.literal([3, 4])]),
        retries: z4.union([z4.literal(0), z4.literal(1)]).optional(),
        severity: z4.nativeEnum(Severity),
        side: z4.literal('left')
      });
      expect(createUploadTemplateCSV(instrumentWith(schema)).content).toBe(
        unparse([
          ['subjectID', 'date', 'arena', 'retries', 'severity', 'side'],
          ['string', 'yyyy-mm-dd', '1/2/3/4', '0/1 (optional)', '0/1', 'left']
        ])
      );
    });

    it('should show the keys of a record keyed by an enum, and a generic key for one keyed by any string', () => {
      const schema = z4.object({
        ratings: z4.record(z4.enum(['monday', 'friday']), z4.union([z4.literal(1), z4.literal(2)])),
        weights: z4.record(z4.string(), z4.number()).optional()
      });
      expect(createUploadTemplateCSV(instrumentWith(schema)).content).toBe(
        unparse([
          ['subjectID', 'date', 'ratings', 'weights'],
          ['string', 'yyyy-mm-dd', 'RECORD(monday: 1/2, friday: 1/2)', 'RECORD(key: number, ...) (optional)']
        ])
      );
    });

    it('should describe a refined, transformed or preprocessed field by the type a cell is read as', () => {
      const schema = z4.object({
        preprocessed: z4.preprocess(Number, z4.number()),
        refined: z4.number().refine(Boolean),
        transformed: z4.number().optional().transform(String)
      });
      expect(createUploadTemplateCSV(instrumentWith(schema)).content).toBe(
        unparse([
          ['subjectID', 'date', 'preprocessed', 'refined', 'transformed'],
          ['string', 'yyyy-mm-dd', 'number', 'number', 'number (optional)']
        ])
      );
    });

    it('should reject a record whose keys are neither an enum nor strings', () => {
      const schema = z4.object({ byIndex: z4.record(z4.number(), z4.number()) });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(schema)))).toMatchObject({
        en: "Unsupported Zod record: keys must be an enum or strings at column name: 'byIndex'"
      });
    });

    it('should reject a record whose values could contain the separators of a RECORD cell', () => {
      const schema = z4.object({ notes: z4.record(z4.string(), z4.string()) });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(schema)))).toMatchObject({
        en: "Unsupported Zod record: values must be numbers or fixed choices, not 'string' at column name: 'notes'"
      });
    });

    it('should reject a union with a member that is not a literal, since a cell could not say which member it is', () => {
      const schema = z4.object({ mixed: z4.union([z4.literal(1), z4.string()]) });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(schema)))).toMatchObject({
        en: "Unsupported Zod union: every member must be a literal value at column name: 'mixed'"
      });
    });

    it('should reject a literal that a cell cannot express', () => {
      const schema = z4.object({ nothing: z4.literal(null) });
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(schema)))).toMatchObject({
        en: "Unsupported literal value 'null' of type 'object' at column name: 'nothing'"
      });
    });

    it('should reject a schema that is not an object', () => {
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(z4.string())))).toMatchObject({
        en: 'Expected schema to be instance of ZodObject'
      });
    });

    it('should name the column and type of a field that cannot be represented in a CSV', () => {
      expect(
        uploadErrorOf(() => createUploadTemplateCSV(instrumentWith(z4.object({ pair: z4.tuple([z4.string()]) }))))
      ).toMatchObject({ en: "Unsupported Zod type 'tuple' at column name: 'pair'" });
    });
  });

  describe('processInstrumentCSV', () => {
    const mockInstrument = instrumentWith(
      z4.object({
        feedback: z4.string(),
        score: z4.number()
      })
    );

    it('should process valid CSV data', async () => {
      const csvContent = unparse([
        ['subjectID', 'date', 'score', 'feedback'],
        ['subject1', '2024-01-15', '92', 'Excellent work']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod4.processInstrumentCSV(file, mockInstrument);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        feedback: 'Excellent work',
        score: 92,
        subjectID: 'subject1'
      });
    });

    it('should locate a number that cannot be converted by column and row', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'feedback'],
        ['subject1', '2024-01-15', 'invalid_number', 'text']
      ]);
      await expectRejection(
        Zod4.processInstrumentCSV(file, mockInstrument),
        "Invalid number type: 'invalid_number' at column name: 'score' and row number '1'"
      );
    });

    it('should parse a date column into the date it names', async () => {
      const instrumentWithDate = instrumentWith(
        z4.object({
          eventDate: z4.date()
        })
      );

      const csvContent = unparse([
        ['subjectID', 'date', 'eventDate'],
        ['subject1', '2024-01-01', '2024-06-15']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod4.processInstrumentCSV(file, instrumentWithDate);

      expect(result).toHaveLength(1);
      expect(result[0]?.eventDate).toStrictEqual(new Date('2024-06-15'));
    });

    it('should process enum values', async () => {
      const instrumentWithEnum = instrumentWith(
        z4.object({
          status: z4.enum(['pending', 'active', 'completed'])
        })
      );

      const csvContent = unparse([
        ['subjectID', 'date', 'status'],
        ['subject1', '2024-01-01', 'active']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod4.processInstrumentCSV(file, instrumentWithEnum);

      expect(result).toHaveLength(1);
      expect(result[0]?.status).toBe('active');
    });

    it('should convert a cell to the literal it names, with the type the schema declares', async () => {
      const instrument = instrumentWith(
        z4.object({
          arena: z4.union([z4.literal(1), z4.literal(2), z4.literal(3), z4.literal(4)]),
          retries: z4.union([z4.literal(0), z4.literal(1)]).optional(),
          severity: z4.nativeEnum(Severity),
          side: z4.literal('left')
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'arena', 'retries', 'severity', 'side'],
        ['subject1', '2024-01-01', '3', '', '1', 'left']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toStrictEqual([
        { arena: 3, date: new Date('2024-01-01'), retries: undefined, severity: 1, side: 'left', subjectID: 'subject1' }
      ]);
    });

    it('should leave converting a transformed or preprocessed field to the API, so it is not converted twice', async () => {
      const instrument = instrumentWith(
        z4.object({
          doubled: z4.preprocess((value) => Number(value) * 2, z4.number()),
          height: z4.number().transform((inches) => inches * 2.54),
          note: z4.string().transform(Number).optional()
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'doubled', 'height', 'note'],
        ['subject1', '2024-01-01', '3', '10', '']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([
        { doubled: 3, height: 10, note: undefined }
      ]);
    });

    it('should reject a value outside the allowed literals, naming them with the column and row', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'arena'],
        ['subject1', '2024-01-01', '5']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.object({ arena: z4.union([z4.literal(1), z4.literal(2)]) }))),
        "Invalid value '5': expected one of 1/2 at column name: 'arena' and row number '1'"
      );
    });

    it('should reject an enum value outside its options by column and row, rather than as a schema failure', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'level'],
        ['subject1', '2024-01-01', 'medium']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.object({ level: z4.enum(['low', 'high']) }))),
        "Invalid value 'medium': expected one of low/high at column name: 'level' and row number '1'"
      );
    });

    it('should convert each value of a record with the type the schema declares', async () => {
      const instrument = instrumentWith(
        z4.object({
          ratings: z4.record(z4.enum(['monday', 'friday']), z4.union([z4.literal(1), z4.literal(2), z4.literal(3)])),
          weights: z4.record(z4.string(), z4.number())
        })
      );
      const file = csvFile([
        ['subjectID', 'date', 'ratings', 'weights'],
        ['subject1', '2024-01-01', 'RECORD(monday: 3, friday: 1)', 'RECORD(week1: 21.5)']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([
        { ratings: { friday: 1, monday: 3 }, weights: { week1: 21.5 } }
      ]);
    });

    it('should reject a key outside the keys of a record, naming them with the column and row', async () => {
      const instrument = instrumentWith(z4.object({ ratings: z4.record(z4.enum(['monday', 'friday']), z4.number()) }));
      const file = csvFile([
        ['subjectID', 'date', 'ratings'],
        ['subject1', '2024-01-01', 'RECORD(monday: 3, sunday: 1)']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrument),
        "Unknown key 'sunday' in RECORD: expected one of monday/friday at column name: 'ratings' and row number '1'"
      );
    });

    it('should process array of objects', async () => {
      const instrumentWithArray = instrumentWith(
        z4.object({
          items: z4.array(
            z4.object({
              name: z4.string(),
              quantity: z4.number()
            })
          )
        })
      );

      const csvContent = unparse([
        ['subjectID', 'date', 'items'],
        ['subject1', '2024-01-01', 'RECORD_ARRAY(name:item1,quantity:5;name:item2,quantity:3;)']
      ]);
      const file = new File([csvContent], 'data.csv', { type: 'text/csv' });

      const result = await Zod4.processInstrumentCSV(file, instrumentWithArray);

      expect(result).toHaveLength(1);
      expect(result[0]?.items).toHaveLength(2);
      expect(result[0]?.items).toEqual([
        { name: 'item1', quantity: 5 },
        { name: 'item2', quantity: 3 }
      ]);
    });

    it('should convert booleans, sets and optional values', async () => {
      const instrument = instrumentWith(
        z4.object({ done: z4.boolean(), note: z4.string().optional(), tags: z4.set(z4.string()) })
      );
      const file = csvFile([
        ['subjectID', 'date', 'done', 'note', 'tags'],
        ['subject1', '2024-01-01', 'True', '', 'SET(a, b)']
      ]);
      await expect(processInstrumentCSV(file, instrument)).resolves.toStrictEqual([
        { date: new Date('2024-01-01'), done: true, note: undefined, subjectID: 'subject1', tags: new Set(['a', 'b']) }
      ]);
    });

    it('should read a missing trailing cell as blank, so a short row is not an error', async () => {
      const instrument = instrumentWith(z4.object({ note: z4.string().optional() }));
      const file = new File(['subjectID,date,note\nsubject1,2024-01-01'], 'data.csv', { type: 'text/csv' });
      await expect(processInstrumentCSV(file, instrument)).resolves.toMatchObject([{ note: undefined }]);
    });

    it('should reject rather than hang when a refinement throws', async () => {
      const failure = new Error('refinement failed');
      const refined = z4.number().refine(() => {
        throw failure;
      });
      const file = csvFile([
        ['subjectID', 'date', 'score'],
        ['subject1', '2024-01-01', '1']
      ]);
      await expect(processInstrumentCSV(file, instrumentWith(z4.object({ score: refined })))).rejects.toBe(failure);
    });

    it('should reject rather than hang when the file cannot be read', async () => {
      const file = csvFile([['subjectID', 'date', 'score', 'feedback']]);
      const failure = new DOMException('The file changed on disk', 'NotReadableError');
      vi.spyOn(file, 'arrayBuffer').mockRejectedValue(failure);
      await expect(processInstrumentCSV(file, mockInstrument)).rejects.toBe(failure);
    });

    it('should reject a schema that is not an object', async () => {
      const file = csvFile([['subjectID'], ['subject1']]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.string())),
        'Expected schema to be instance of ZodObject'
      );
    });

    it('should reject a CSV with headers but no rows of data', async () => {
      const file = csvFile([['subjectID', 'date', 'score', 'feedback']]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'CSV does not contain any rows of data',
        'El archivo CSV no contiene ninguna fila de datos'
      );
    });

    it('should name the invisible character hidden in the first subject ID', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'feedback'],
        ['subject1\u00ad', '2024-01-01', '1', 'ok']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Subject ID at row 1 contains non-visible characters (U+00AD)',
        'El identificador del sujeto en la fila 1 contiene caracteres no visibles (U+00AD)'
      );
    });

    it('should name the invisible character hidden in the first date', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'feedback'],
        ['subject1', '\u180e2024-01-01', '1', 'ok']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Date at row 1 contains non-visible characters (U+180E)',
        'La fecha en la fila 1 contiene caracteres no visibles (U+180E)'
      );
    });

    it('should name the row and column of an invisible character in any other value', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'feedback'],
        ['subject1', '2024-01-01', '1', 'o\u200bk']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        "Value at row 1 and column 'feedback' contains non-visible characters (U+200B)",
        "El valor en la fila 1 y la columna 'feedback' contiene caracteres no visibles (U+200B)"
      );
    });

    it('should skip the sample data row copied from the template', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score', 'feedback'],
        ['string', 'yyyy-mm-dd', 'number', 'string'],
        ['subject1', '2024-01-01', '1', 'ok'],
        ['subject2', '2024-01-02', '2', 'ok']
      ]);
      await expect(processInstrumentCSV(file, mockInstrument)).resolves.toMatchObject([
        { subjectID: 'subject1' },
        { subjectID: 'subject2' }
      ]);
    });

    it('should reject a column that is not in the template', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'extra'],
        ['subject1', '2024-01-01', 'x']
      ]);
      await expectRejection(
        processInstrumentCSV(file, mockInstrument),
        'Schema value at column 2 is not defined. Check whether the column was edited or deleted from the original template.',
        'El valor del esquema en la columna 2 no está definido. Compruebe si la columna se modificó o se eliminó de la plantilla original.'
      );
    });

    it('should locate a value that cannot be converted by column and row', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'done'],
        ['subject1', '2024-01-01', 'maybe']
      ]);
      await expect(processInstrumentCSV(file, instrumentWith(z4.object({ done: z4.boolean() })))).rejects.toMatchObject(
        {
          description: {
            en: "Undecipherable boolean type: 'maybe' at column name: 'done' and row number '1'",
            fr: "Type booléen indéchiffrable : 'maybe' au nom de colonne : 'done' et numéro de ligne '1'"
          }
        }
      );
    });

    it.each([
      [
        'items',
        'RECORD_ARRAY(a:b)',
        z4.array(z4.string()),
        "Unsupported type for innerType of array record 'string': must be 'object'"
      ],
      ['nested', 'a', z4.object({ a: z4.string() }), "Unsupported Zod type 'object'"],
      ['items', 'items', z4.array(z4.object({ name: z4.string() })), 'Syntax error in RECORD_ARRAY declaration: items'],
      [
        'items',
        'RECORD_ARRAY(name:a,,name:b)',
        z4.array(z4.object({ name: z4.string() })),
        'One or more of the record fields was left empty'
      ],
      ['items', 'RECORD_ARRAY(:a)', z4.array(z4.object({ name: z4.string() })), 'Malformed record at index 0']
    ])(
      'should reject %s value %j as unconvertible, naming the column and row',
      async (column, value, schema, message) => {
        const file = csvFile([
          ['subjectID', 'date', column],
          ['subject1', '2024-01-01', value]
        ]);
        await expectRejection(
          processInstrumentCSV(file, instrumentWith(z4.object({ [column]: schema }))),
          `${message} at column name: '${column}' and row number '1'`
        );
      }
    );

    it('should fall back to a generic error when a value fails to convert for an unexpected reason', async () => {
      const unreadable = Object.defineProperty(z4.string(), 'def', {
        get(): never {
          throw new Error('def is unreadable');
        }
      });
      const file = csvFile([
        ['subjectID', 'date', 'unreadable'],
        ['subject1', '2024-01-01', '1']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.object({ unreadable }))),
        'Could not parse the CSV file'
      );
    });

    it('should reject a RECORD_ARRAY field the schema does not declare, naming the keys it accepts', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'items'],
        ['subject1', '2024-01-01', 'RECORD_ARRAY(unknown:a)']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.object({ items: z4.array(z4.object({ name: z4.string() })) }))),
        "Unknown key 'unknown' in RECORD_ARRAY: expected one of name at column name: 'items' and row number '1'"
      );
    });

    it('should reject a RECORD_ARRAY field named for an inherited property, which a presence check would admit', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'items'],
        ['subject1', '2024-01-01', 'RECORD_ARRAY(toString:a)']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.object({ items: z4.array(z4.object({ name: z4.string() })) }))),
        "Unknown key 'toString' in RECORD_ARRAY: expected one of name at column name: 'items' and row number '1'"
      );
    });

    it('should reject a row the instrument schema does not accept', async () => {
      const file = csvFile([
        ['subjectID', 'date', 'score'],
        ['subject1', '2024-01-01', '11']
      ]);
      await expectRejection(
        processInstrumentCSV(file, instrumentWith(z4.object({ score: z4.number().max(10) }))),
        'Schema parsing failed: refer to the browser console for further details',
        'Error al analizar el esquema: consulte la consola del navegador para obtener más detalles'
      );
    });
  });
});

// The validation schema of the comprehensive form example in
// packages/instrument-guidelines/AGENTS.md §14.1, copied here: an instrument written from the guide
// has to be uploadable.
/* eslint-disable perfectionist/sort-objects -- kept in the guide's order, so the copy can be compared with its source line by line */
const guideComprehensiveFormSchema = z4
  .object({
    agreedToTerms: z4.boolean(),
    currentlyEmployed: z4.boolean(),
    dateOfBirth: z4.date(),
    overallHappiness: z4.number().int().min(1).max(10),
    educationLevel: z4.union([z4.literal(1), z4.literal(2), z4.literal(3)]),
    firstName: z4.string(),
    preferredLanguage: z4.enum(['en', 'fr']),
    additionalComments: z4.string().optional(),
    preferredActivities: z4.set(z4.enum(['reading', 'sports', 'cooking'])),
    weeklyMoodRatings: z4.record(
      z4.enum(['monday', 'wednesday', 'friday']),
      z4.union([z4.literal(1), z4.literal(2), z4.literal(3), z4.literal(4)])
    ),
    medications: z4.array(
      z4.object({
        medicationName: z4.string(),
        dosageMg: z4.number()
      })
    ),
    hasChronicCondition: z4.boolean(),
    chronicConditionName: z4.string().optional()
  })
  .superRefine((data, ctx) => {
    if (data.hasChronicCondition && !data.chronicConditionName) {
      ctx.addIssue({
        code: 'custom',
        path: ['chronicConditionName'],
        message: 'This field is required / Ce champ est obligatoire.'
      });
    }
  });
/* eslint-enable perfectionist/sort-objects */

const guideComprehensiveFormColumns = [
  'subjectID',
  'date',
  'agreedToTerms',
  'currentlyEmployed',
  'dateOfBirth',
  'overallHappiness',
  'educationLevel',
  'firstName',
  'preferredLanguage',
  'additionalComments',
  'preferredActivities',
  'weeklyMoodRatings',
  'medications',
  'hasChronicCondition',
  'chronicConditionName'
];

describe('createUploadTemplateCSV', () => {
  it("should describe every field of the instrument guide's comprehensive form example", () => {
    expect(createUploadTemplateCSV(instrumentWith(guideComprehensiveFormSchema)).content).toBe(
      unparse([
        guideComprehensiveFormColumns,
        [
          'string',
          'yyyy-mm-dd',
          'true/false',
          'true/false',
          'yyyy-mm-dd',
          'number',
          '1/2/3',
          'string',
          'en/fr',
          'string (optional)',
          'SET(reading/sports/cooking)',
          'RECORD(monday: 1/2/3/4, wednesday: 1/2/3/4, friday: 1/2/3/4)',
          'RECORD_ARRAY(medicationName: string,dosageMg: number; ...)',
          'true/false',
          'string (optional)'
        ]
      ])
    );
  });
});

describe('processInstrumentCSV', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it.each([
    ['Zod 3', z3.object({})],
    ['Zod 4', z4.object({})]
  ])(
    'should read a date with a time, and one as a US spreadsheet saves it, in local time for a %s form',
    async (_, schema) => {
      vi.stubEnv('TZ', 'America/Toronto');
      const file = csvFile([
        ['subjectID', 'date'],
        ['subject1', '2025-01-07T14:30'],
        ['subject2', '1/15/2024']
      ]);
      await expect(processInstrumentCSV(file, instrumentWith(schema))).resolves.toMatchObject([
        { date: new Date('2025-01-07T19:30:00.000Z') },
        { date: new Date('2024-01-15T05:00:00.000Z') }
      ]);
    }
  );

  it.each([
    ['Zod 3', z3.object({ due: z3.date() })],
    ['Zod 4', z4.object({ due: z4.date() })]
  ])("should accept a future date in a %s form's own field, such as when something is due", async (_, schema) => {
    vi.useFakeTimers({ now: new Date('2026-06-22T12:00:00Z'), toFake: ['Date'] });
    const file = csvFile([
      ['subjectID', 'date', 'due'],
      ['subject1', '2026-06-22', '2027-06-22']
    ]);
    await expect(processInstrumentCSV(file, instrumentWith(schema))).resolves.toMatchObject([
      { date: new Date('2026-06-22'), due: new Date('2027-06-22') }
    ]);
  });

  it.each([
    ['Zod 3', z3.object({})],
    ['Zod 4', z4.object({})]
  ])(
    'should quote a collection date in the future as written, with the row it is in, for a %s form',
    async (_, schema) => {
      vi.useFakeTimers({ now: new Date('2026-06-22T12:00:00Z'), toFake: ['Date'] });
      const file = csvFile([
        ['subjectID', 'date'],
        ['string', 'yyyy-mm-dd'],
        ['subject1', '2026-06-22'],
        ['subject2', '6/22/27']
      ]);
      await expect(processInstrumentCSV(file, instrumentWith(schema))).rejects.toMatchObject({
        description: {
          en: "Date is in the future: '6/22/27' at column name: 'date' and row number '2'",
          es: "La fecha está en el futuro: '6/22/27' en la columna: 'date' y el número de fila '2'",
          fr: "La date est dans le futur : '6/22/27' au nom de colonne : 'date' et numéro de ligne '2'"
        }
      });
    }
  );

  describe.each([
    ['Zod 3', z3.object({ name: z3.string() })],
    ['Zod 4', z4.object({ name: z4.string() })]
  ])('files with accented letters, for a %s form', (_, schema) => {
    const processBytes = (...parts: BlobPart[]) => {
      return processInstrumentCSV(new File(parts, 'data.csv'), instrumentWith(schema));
    };

    it.each([
      ['without', ''],
      ['with', '\ufeff']
    ])('should read UTF-8 %s a byte order mark', async (_, byteOrderMark) => {
      await expect(processBytes(`${byteOrderMark}subjectID,date,name\nPé,2024-01-01,Zoë\n`)).resolves.toMatchObject([
        { name: 'Zoë', subjectID: 'Pé' }
      ]);
    });

    it('should refuse Windows-1252, the plain CSV of Excel, rather than give Pé and Pè one ID', async () => {
      // In Windows-1252, as in Latin-1, é is the byte E9 and è the byte E8.
      const bytes = Buffer.from('subjectID,date,name\nPé,2024-01-01,Zoe\nPè,2024-01-01,Zoe\n', 'latin1');
      await expect(processBytes(bytes)).rejects.toMatchObject({
        description: {
          en: "This file has letters that could not be read. In Excel, save the original again with the file type 'CSV UTF-8', then upload the new file",
          es: "Este archivo tiene letras que no se pudieron leer. En Excel, guarde de nuevo el original con el tipo de archivo 'CSV UTF-8' y cargue el archivo nuevo",
          fr: "Ce fichier contient des lettres qui n'ont pas pu être lues. Dans Excel, enregistrez de nouveau l'original avec le type de fichier 'CSV UTF-8', puis téléversez le nouveau fichier"
        }
      });
    });

    it('should refuse a file whose letters an earlier program already replaced', async () => {
      await expect(processBytes('subjectID,date,name\nsubject1,2024-01-01,Zo\ufffd\n')).rejects.toBeInstanceOf(
        UploadError
      );
    });
  });

  it.each([
    ['little', (text: string) => Buffer.from(`\ufeff${text}`, 'utf16le')],
    ['big', (text: string) => Buffer.from(`\ufeff${text}`, 'utf16le').swap16()]
  ])('should read a file saved as %s-endian UTF-16', async (_, encode) => {
    const file = new File([encode('subjectID\tdate\tname\nsubject1\t2024-01-01\tZoë\n')], 'data.csv');
    await expect(processInstrumentCSV(file, instrumentWith(z4.object({ name: z4.string() })))).resolves.toMatchObject([
      { name: 'Zoë', subjectID: 'subject1' }
    ]);
  });

  it.each([
    ['Zod 3', z3.object({ date: z3.date().optional() })],
    ['refined Zod 3', z3.object({ date: z3.date().optional() }).refine(Boolean)],
    ['Zod 4', z4.object({ date: z4.date().optional() })]
  ])(
    'should refuse a %s form with a date field of its own, whose answers no file could tell from the collection date',
    async (_, schema) => {
      const instrument = instrumentWith(schema);
      const description = {
        en: "This instrument cannot be uploaded to, because its field 'date' has the same name as a column that every upload has",
        es: "No se pueden cargar datos para este instrumento, porque su campo 'date' tiene el mismo nombre que una columna que toda carga incluye",
        fr: "Il est impossible de téléverser des données pour cet instrument, car son champ 'date' porte le même nom qu'une colonne présente dans tout téléversement"
      };
      expect(uploadErrorOf(() => createUploadTemplateCSV(instrument))).toStrictEqual(description);
      const file = csvFile([
        ['subjectID', 'date'],
        ['subject1', '2024-01-01']
      ]);
      await expect(processInstrumentCSV(file, instrument)).rejects.toMatchObject({ description });
    }
  );

  describe.each([
    ['Zod 3', z3.object({ note: z3.string().optional(), score: z3.number().optional() })],
    ['Zod 4', z4.object({ note: z4.string().optional(), score: z4.number().optional() })]
  ])('files that would put a value in the wrong place, for a %s form', (_, schema) => {
    const processText = (...lines: string[]) => {
      return processInstrumentCSV(new File([lines.join('\n')], 'data.csv'), instrumentWith(schema));
    };

    it('should refuse a column that is there twice, since only one of its values could be kept', async () => {
      await expect(processText('subjectID,date, subjectID ', 'subject1,2024-01-01,subject2')).rejects.toMatchObject({
        description: {
          en: "Column 'subjectID' appears more than once in the header",
          es: "La columna 'subjectID' aparece más de una vez en el encabezado",
          fr: "La colonne 'subjectID' apparaît plus d'une fois dans l'en-tête"
        }
      });
      await expectRejection(
        processText('subjectID,date,note,note', 'subject1,2024-01-01,a,b'),
        "Column 'note' appears more than once in the header"
      );
    });

    it('should refuse an unclosed quotation mark, which would hide every later row in one answer', async () => {
      await expect(
        processText(
          'subjectID,date,note',
          'subject1,2024-01-01,ok',
          'subject2,2024-01-01,"tired',
          'subject3,2024-01-01,ok'
        )
      ).rejects.toMatchObject({
        description: {
          en: 'Row 2 contains an unclosed or misplaced quotation mark',
          es: 'La fila 2 contiene una comilla sin cerrar o mal colocada',
          fr: 'La ligne 2 contient un guillemet non fermé ou mal placé'
        }
      });
    });

    it('should refuse text after a closing quotation mark, which can also run into later rows', async () => {
      await expectRejection(
        processText('subjectID,date,note', 'subject1,2024-01-01,"very" tired', 'subject2,2024-01-01,"ok"'),
        'Row 1 contains an unclosed or misplaced quotation mark'
      );
    });

    it("should count neither blank lines nor the template's sample row in the row of a quotation mark", async () => {
      await expectRejection(
        processText(
          'subjectID,date,note',
          'string,yyyy-mm-dd,string',
          '',
          'subject1,2024-01-01,ok',
          'subject2,,"tired'
        ),
        'Row 2 contains an unclosed or misplaced quotation mark'
      );
    });

    it('should say that a misplaced quotation mark is in the header', async () => {
      await expect(processText('subjectID,date,"note', 'subject1,2024-01-01,ok')).rejects.toMatchObject({
        description: {
          en: 'The header contains an unclosed or misplaced quotation mark',
          es: 'El encabezado contiene una comilla sin cerrar o mal colocada',
          fr: "L'en-tête contient un guillemet non fermé ou mal placé"
        }
      });
    });

    it('should accept quoted commas, quotation marks and line breaks', async () => {
      await expect(
        processText('subjectID,date,note', 'subject1,2024-01-01,"a ""b"", c\nd"', 'subject2,2024-01-01,5" tall')
      ).resolves.toMatchObject([{ note: 'a "b", c\nd' }, { note: '5" tall' }]);
    });

    it('should not take a file with a single column, whose separator cannot be detected, for a quoting error', async () => {
      await expectRejection(
        processText('subjectID', 'subject1'),
        'Schema parsing failed: refer to the browser console for further details',
        'Error al analizar el esquema: consulte la consola del navegador para obtener más detalles'
      );
    });

    it('should refuse a value past the last column, where an unquoted comma pushes the end of an answer', async () => {
      await expect(
        processText('subjectID,date,score,note', 'subject1,2024-01-01,1,ok', 'subject2,2024-01-01,1,tired, but ok')
      ).rejects.toMatchObject({
        description: {
          en: "Row 2 has a value past the last column: 'but ok'. A value that contains the column separator must be in quotation marks",
          es: "La fila 2 tiene un valor después de la última columna: 'but ok'. Un valor que contiene el separador de columnas debe ir entre comillas",
          fr: "La ligne 2 a une valeur après la dernière colonne : 'but ok'. Une valeur qui contient le séparateur de colonnes doit être entre guillemets"
        }
      });
    });

    it('should accept blank cells past the last column, which a spreadsheet may add', async () => {
      await expect(processText('subjectID,date,note', 'subject1,2024-01-01,ok,,')).resolves.toMatchObject([
        { note: 'ok' }
      ]);
    });
  });

  it('should keep the values of an optional column whose header has spaces around it', async () => {
    const file = csvFile([
      ['subjectID', 'date', ' note '],
      ['subject1', '2024-01-01', 'tired']
    ]);
    await expect(
      processInstrumentCSV(file, instrumentWith(z4.object({ note: z4.string().optional() })))
    ).resolves.toMatchObject([{ note: 'tired' }]);
  });

  const moveToNextDay = (value: unknown) => {
    (value as Date).setUTCDate((value as Date).getUTCDate() + 1);
    return value;
  };

  it.each([
    ['Zod 3', z3.object({ due: z3.preprocess(moveToNextDay, z3.date()) })],
    ['Zod 4', z4.object({ due: z4.preprocess(moveToNextDay, z4.date()) })]
  ])(
    'should send an answer as written when a preprocessor of a %s form changes the date it is given',
    async (_, schema) => {
      const file = csvFile([
        ['subjectID', 'date', 'due'],
        ['subject1', '2024-01-01', '2024-01-02']
      ]);
      const [row] = await processInstrumentCSV(file, instrumentWith(schema));
      expect(row).toMatchObject({ due: new Date('2024-01-02') });
      // The API parses what it is sent, once.
      expect(schema.parse(row)).toStrictEqual({ due: new Date('2024-01-03') });
    }
  );

  it("should import a row written for the instrument guide's comprehensive form example", async () => {
    const file = csvFile([
      guideComprehensiveFormColumns,
      [
        'subject1',
        '2024-01-01',
        'true',
        'false',
        '1990-05-17',
        '7',
        '2',
        'Ada',
        'fr',
        '',
        'SET(reading, cooking)',
        'RECORD(monday: 3, wednesday: 4, friday: 2)',
        'RECORD_ARRAY(medicationName: Aspirin, dosageMg: 81;)',
        'false',
        ''
      ]
    ]);
    await expect(processInstrumentCSV(file, instrumentWith(guideComprehensiveFormSchema))).resolves.toStrictEqual([
      {
        additionalComments: undefined,
        agreedToTerms: true,
        chronicConditionName: undefined,
        currentlyEmployed: false,
        date: new Date('2024-01-01'),
        dateOfBirth: new Date('1990-05-17'),
        educationLevel: 2,
        firstName: 'Ada',
        hasChronicCondition: false,
        medications: [{ dosageMg: 81, medicationName: 'Aspirin' }],
        overallHappiness: 7,
        preferredActivities: new Set(['cooking', 'reading']),
        preferredLanguage: 'fr',
        subjectID: 'subject1',
        weeklyMoodRatings: { friday: 2, monday: 3, wednesday: 4 }
      }
    ]);
  });
});

describe('reformatInstrumentData', () => {
  const group: Group = {
    accessibleInstrumentIds: [],
    createdAt: new Date('2026-01-01'),
    id: 'group-1',
    instrumentRepoIds: [],
    name: 'Group One',
    settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
    subjectIds: [],
    type: 'CLINICAL',
    updatedAt: new Date('2026-01-02'),
    userIds: []
  };

  const data = [{ date: new Date('2024-01-01'), score: 5, subjectID: 'subject1' }];

  it('should scope each subject ID to the current group and separate the record data', () => {
    expect(
      reformatInstrumentData({
        currentGroup: group,
        currentUsername: 'jdoe',
        data,
        instrument: unilingualFormInstrument.instance
      })
    ).toStrictEqual({
      groupId: 'group-1',
      instrumentId: unilingualFormInstrument.instance.id,
      records: [{ data: { score: 5 }, date: new Date('2024-01-01'), subjectId: 'Group_One$subject1' }],
      username: 'jdoe'
    });
  });

  it('should scope subject IDs to root and omit the username when there is no group or user', () => {
    expect(
      reformatInstrumentData({
        currentGroup: null,
        currentUsername: null,
        data,
        instrument: unilingualFormInstrument.instance
      })
    ).toMatchObject({
      groupId: undefined,
      records: [{ subjectId: 'root$subject1' }],
      username: undefined
    });
  });

  it('should leave a name hash unscoped, so its records join the existing subject rather than a duplicate', () => {
    const nameHash = '520be817915752b50f418a743a54b692ce8e2a0a3421931598ffad246182568f';
    expect(
      reformatInstrumentData({
        currentGroup: group,
        data: [{ ...data[0], subjectID: nameHash }],
        instrument: unilingualFormInstrument.instance
      }).records
    ).toMatchObject([{ subjectId: nameHash }]);
  });
});

describe('findRepeatedRowIndexes', () => {
  const date = new Date('2024-12-04');
  const row = { data: { weight: 21.4 }, date, subjectId: 'Group$M001' };

  it('should list each later copy of a row and not its first occurrence, so dropping them keeps one copy', () => {
    const other = { ...row, subjectId: 'Group$M002' };
    expect(findRepeatedRowIndexes([row, other, row, { ...row }])).toStrictEqual([2, 3]);
  });

  it('should list nothing for rows that differ in subject, date or data', () => {
    expect(
      findRepeatedRowIndexes([
        row,
        { ...row, subjectId: 'Group$M002' },
        { ...row, date: new Date('2024-12-05') },
        { ...row, data: { weight: 21.5 } }
      ])
    ).toStrictEqual([]);
  });
});

describe('serializeUploadRecords', () => {
  it('should tag the dates and sets inside row data, so the API can revive them', () => {
    const date = new Date('2024-12-04T00:00:00.000Z');
    // The CSV page hands over parsed values the `Json` type does not admit.
    const data = { seen: date, tags: new Set(['a']) } as unknown as Json;
    expect(serializeUploadRecords([{ data, date, subjectId: 'subject-1' }])).toStrictEqual([
      {
        data: {
          seen: { __deserializedType: 'Date', __isSerializedType: true, value: date.toISOString() },
          tags: { __deserializedType: 'Set', __isSerializedType: true, value: ['a'] }
        },
        date,
        subjectId: 'subject-1'
      }
    ]);
  });
});
