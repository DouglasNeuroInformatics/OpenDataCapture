/* eslint-disable @typescript-eslint/no-namespace -- Zod3 and Zod4 each export same-named helpers (createUploadTemplateCSV, processInstrumentCSV) for one zod major, and callers address them as Zod3.x and Zod4.x */

import {
  isNumberLike,
  isObjectLike,
  isPlainObject,
  isZodType,
  parseNumber,
  replacer
} from '@douglasneuroinformatics/libjs';
import type { Language } from '@douglasneuroinformatics/libui/i18n';
import { computeRecordFingerprint } from '@opendatacapture/instrument-utils';
import type { AnyUnilingualFormInstrument, FormTypes, Json } from '@opendatacapture/runtime-core';
import type { TokenGroup } from '@opendatacapture/schemas/auth';
import { isFutureCollectionDate } from '@opendatacapture/schemas/core';
import type { UnilingualInstrumentInfo } from '@opendatacapture/schemas/instrument';
import type { UploadInstrumentRecordsData } from '@opendatacapture/schemas/instrument-records';
import { toStoredSubjectId } from '@opendatacapture/subject-utils';
import { mapValues } from 'lodash-es';
import { parse, unparse } from 'papaparse';
import type { Merge } from 'type-fest';
import { z as z3 } from 'zod/v3';
import { z as z4 } from 'zod/v4';

import { LANGUAGES } from './language';

const INTERNAL_HEADERS = ['subjectID', 'date'];

const INTERNAL_HEADERS_SAMPLE_DATA = ['string', 'yyyy-mm-dd'];

const SUBJECT_ID_REGEX = /^[^$\s]+$/;

function parseBooleanEntry(entry: string): boolean {
  if (entry.toLowerCase() === 'true') {
    return true;
  } else if (entry.toLowerCase() === 'false') {
    return false;
  }
  throw new UploadError({
    en: `Undecipherable boolean type: '${entry}'`,
    es: `Tipo booleano indescifrable: '${entry}'`,
    fr: `Type booléen indéchiffrable : '${entry}'`
  });
}

function parseDateEntry(entry: string): Date {
  const date = new Date(entry);
  if (Number.isNaN(date.getTime())) {
    throw new UploadError({
      en: `Failed to parse date: '${entry}'`,
      es: `Error al analizar la fecha: '${entry}'`,
      fr: `Échec de l'analyse de la date : '${entry}'`
    });
  }
  return date;
}

function parseNumberEntry(entry: string): number {
  if (isNumberLike(entry)) {
    return parseNumber(entry);
  }
  throw new UploadError({
    en: `Invalid number type: '${entry}'`,
    es: `Tipo de número no válido: '${entry}'`,
    fr: `Type de nombre invalide : '${entry}'`
  });
}

function parseSetEntry(entry: string): Set<string> {
  const set = extractSetEntry(entry);
  if (set.size === 0) {
    throw new UploadError({
      en: 'Empty set is not allowed',
      es: 'No se permite un conjunto vacío',
      fr: "Un ensemble vide n'est pas autorisé"
    });
  }
  return set;
}

const ansiEscapeCode = '[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-PRZcf-nqry=><]',
  zeroWidthCharacterExceptNewline =
    '\u0000-\u0009\u000B-\u0019\u001b\u180e\u009b\u00ad\u200b\u2028\u2029\ufeff\ufe00-\ufe0f';

const zeroWidthCharactersExceptNewline = new RegExp(
  // eslint-disable-next-line no-misleading-character-class -- the class lists the zero-width and variation-selector code points on purpose, since they are what this check looks for
  `(?:${ansiEscapeCode})|[${zeroWidthCharacterExceptNewline}]`,
  'g'
);

function nonVisibleCharChecker(entry: string | undefined) {
  if (!entry) {
    return null;
  }

  zeroWidthCharactersExceptNewline.lastIndex = 0;
  const nonVisibleCharCheck = zeroWidthCharactersExceptNewline.exec(entry);
  return nonVisibleCharCheck;
}

const ZOD_TYPE_NAMES = [
  'ZodNumber',
  'ZodString',
  'ZodBoolean',
  'ZodOptional',
  'ZodSet',
  'ZodDate',
  'ZodEnum',
  'ZodArray',
  'ZodObject',
  'ZodEffects',
  'ZodLiteral',
  'ZodNativeEnum',
  'ZodUnion',
  'ZodRecord'
] as const;

type UploadErrorDescription = { [L in Language]?: string };

class UploadError extends Error {
  description: UploadErrorDescription;

  constructor(description: UploadErrorDescription) {
    super();
    this.description = description;
  }
}

class UnexpectedZodTypeError extends UploadError {
  private constructor(description: UploadErrorDescription) {
    super(description);
  }

  static forTypeName(typeName: string | undefined) {
    return new this({
      en: `Unsupported Zod type '${typeName}'`,
      es: `Tipo de Zod no compatible '${typeName}'`,
      fr: `Type Zod non pris en charge '${typeName}'`
    });
  }
}

function locateUploadError(error: UploadError, { column, row }: { column: string; row?: number }): UploadError {
  const location: { [L in Language]: string } =
    row === undefined
      ? {
          en: `at column name: '${column}'`,
          es: `en la columna: '${column}'`,
          fr: `au nom de colonne : '${column}'`
        }
      : {
          en: `at column name: '${column}' and row number '${row}'`,
          es: `en la columna: '${column}' y el número de fila '${row}'`,
          fr: `au nom de colonne : '${column}' et numéro de ligne '${row}'`
        };
  return new UploadError(
    Object.fromEntries(
      LANGUAGES.flatMap((language) => {
        const text = error.description[language];
        return text === undefined ? [] : [[language, `${text} ${location[language]}`]];
      })
    )
  );
}

type LiteralOption = boolean | number | string;

function toLiteralOption(value: unknown): LiteralOption {
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return value;
  }
  throw new UploadError({
    en: `Unsupported literal value '${String(value)}' of type '${typeof value}'`,
    es: `Valor literal no compatible '${String(value)}' de tipo '${typeof value}'`,
    fr: `Valeur littérale non prise en charge '${String(value)}' de type '${typeof value}'`
  });
}

// A numeric TypeScript enum also maps each value back to its name, and those reverse entries are not values.
function enumLikeValues(entries: { [key: string]: number | string }): (number | string)[] {
  const numericValues = new Set(Object.values(entries).filter((value) => typeof value === 'number'));
  return Object.entries(entries)
    .filter(([key]) => !numericValues.has(Number(key)))
    .map(([, value]) => value);
}

function nonLiteralUnionError() {
  return new UploadError({
    en: 'Unsupported Zod union: every member must be a literal value',
    es: 'Unión de Zod no compatible: cada miembro debe ser un valor literal',
    fr: 'Union Zod non prise en charge : chaque membre doit être une valeur littérale'
  });
}

function formatOptions(options: readonly LiteralOption[]) {
  return options.join('/');
}

function parseOptionEntry(entry: string, options: readonly LiteralOption[]): LiteralOption {
  const selectedOption = options.find((option) => String(option) === entry);
  if (selectedOption === undefined) {
    throw new UploadError({
      en: `Invalid value '${entry}': expected one of ${formatOptions(options)}`,
      es: `Valor no válido '${entry}': se esperaba uno de ${formatOptions(options)}`,
      fr: `Valeur invalide '${entry}' : une des valeurs ${formatOptions(options)} était attendue`
    });
  }
  return selectedOption;
}

function sampleDataForColumn(column: string, generateSampleData: () => string): string {
  try {
    return generateSampleData();
  } catch (error) {
    throw error instanceof UploadError ? locateUploadError(error, { column }) : error;
  }
}

function extractSetEntry(entry: string) {
  const result = /SET\(\s*(.*?)\s*\)/.exec(entry);

  if (!result?.[1]) {
    throw new UploadError({
      en: `Failed to extract set value from entry: '${entry}'`,
      es: `Error al extraer el valor del conjunto de la entrada: '${entry}'`,
      fr: `Échec de l'extraction de la valeur de l'ensemble de l'entrée : '${entry}'`
    });
  }
  return new Set(
    result[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function extractRecordArrayEntry(entry: string): { [key: string]: string }[] {
  entry = entry.trim();
  const opening = 'RECORD_ARRAY(';
  const closing = ')';
  if (!entry.startsWith(opening) || !entry.endsWith(closing)) {
    throw new UploadError({
      en: `Syntax error in RECORD_ARRAY declaration: ${entry}`,
      es: `Error de sintaxis en la declaración RECORD_ARRAY: ${entry}`,
      fr: `Erreur de syntaxe dans la déclaration RECORD_ARRAY : ${entry}`
    });
  }
  const result = entry.slice(opening.length, -1);

  const recordArrayDataList = result.split(';');

  if (recordArrayDataList.at(-1) === '') {
    recordArrayDataList.pop();
  }

  return recordArrayDataList.map(parseRecordFields);
}

function parseRecordFields(fieldList: string): { [key: string]: string } {
  const recordsList = fieldList.split(',');
  if (recordsList.some((str) => str === '')) {
    throw new UploadError({
      en: `One or more of the record fields was left empty`,
      es: `Uno o más campos del registro se dejaron vacíos`,
      fr: `Un ou plusieurs champs de l'enregistrement ont été laissés vides`
    });
  }
  const records: { [key: string]: string } = {};
  recordsList.forEach((rawRecord, i) => {
    const separatorIndex = rawRecord.indexOf(':');
    const recordKey = rawRecord.slice(0, separatorIndex).trim();
    const recordValue = rawRecord.slice(separatorIndex + 1).trim();
    if (separatorIndex === -1 || !recordKey) {
      throw new UploadError({
        en: `Malformed record at index ${i}`,
        es: `Registro mal formado en el índice ${i}`,
        fr: `Enregistrement mal formé à l'index ${i}`
      });
    }
    //recordValue can be empty if the value is optional
    records[recordKey] = recordValue;
  });
  return records;
}

function parseRecordEntry(
  entry: string,
  keys: null | readonly string[],
  parseValue: (value: string) => unknown
): { [key: string]: unknown } {
  const opening = 'RECORD(';
  const closing = ')';
  if (!entry.startsWith(opening) || !entry.endsWith(closing)) {
    throw new UploadError({
      en: `Syntax error in RECORD declaration: ${entry}`,
      es: `Error de sintaxis en la declaración RECORD: ${entry}`,
      fr: `Erreur de syntaxe dans la déclaration RECORD : ${entry}`
    });
  }
  return mapValues(parseRecordFields(entry.slice(opening.length, -closing.length)), (value, key) => {
    if (keys && !keys.includes(key)) {
      throw new UploadError({
        en: `Unknown key '${key}' in RECORD: expected one of ${keys.join('/')}`,
        es: `Clave desconocida '${key}' en RECORD: se esperaba una de ${keys.join('/')}`,
        fr: `Clé inconnue '${key}' dans RECORD : une des clés ${keys.join('/')} était attendue`
      });
    }
    return parseValue(value);
  });
}

function formatRecordSample(keys: null | readonly string[], valueSample: string) {
  const fields = keys ? keys.map((key) => `${key}: ${valueSample}`).join(', ') : `key: ${valueSample}, ...`;
  return `RECORD(${fields})`;
}

function unsupportedRecordKeyError() {
  return new UploadError({
    en: 'Unsupported Zod record: keys must be an enum or strings',
    es: 'Registro de Zod no compatible: las claves deben ser un enum o cadenas',
    fr: 'Enregistrement Zod non pris en charge : les clés doivent être un enum ou des chaînes'
  });
}

function unsupportedRecordValueError(typeName: string) {
  return new UploadError({
    en: `Unsupported Zod record: values must be numbers or fixed choices, not '${typeName}'`,
    es: `Registro de Zod no compatible: los valores deben ser números u opciones fijas, no '${typeName}'`,
    fr: `Enregistrement Zod non pris en charge : les valeurs doivent être des nombres ou des choix fixes, pas '${typeName}'`
  });
}

function formatOptionalEntry(s: string, isOptional: boolean) {
  return isOptional ? `${s} (optional)` : s;
}

function detectEncoding([first, second]: Uint8Array) {
  if (first === 0xff && second === 0xfe) {
    return 'utf-16le';
  } else if (first === 0xfe && second === 0xff) {
    return 'utf-16be';
  }
  return 'utf-8';
}

/** Spreadsheets may save UTF-16, which `File.text()` would decode as UTF-8. */
async function readText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = new TextDecoder(detectEncoding(bytes)).decode(bytes);
  // The decoder replaces each byte it cannot read with this character, as in a file saved as Windows-1252.
  if (text.includes('\ufffd')) {
    throw new UploadError({
      en: "This file has letters that could not be read. In Excel, save the original again with the file type 'CSV UTF-8', then upload the new file",
      es: "Este archivo tiene letras que no se pudieron leer. En Excel, guarde de nuevo el original con el tipo de archivo 'CSV UTF-8' y cargue el archivo nuevo",
      fr: "Ce fichier contient des lettres qui n'ont pas pu être lues. Dans Excel, enregistrez de nouveau l'original avec le type de fichier 'CSV UTF-8', puis téléversez le nouveau fichier"
    });
  }
  return text;
}

const CSV_OPTIONS = { header: false, skipEmptyLines: true } as const;

function isSampleRow(line: string[] | undefined) {
  return line?.[0]?.trim() === INTERNAL_HEADERS_SAMPLE_DATA[0] && line?.[1]?.trim() === INTERNAL_HEADERS_SAMPLE_DATA[1];
}

/** `line` counts from zero over the header, the sample row and blank lines, none of which a user's row number counts. */
function quotationMarkError(text: string, line: number) {
  // Papa Parse takes a preview of 0 as no limit.
  const linesBefore = line === 0 ? [] : parse<string[]>(text, { ...CSV_OPTIONS, preview: line }).data;
  if (linesBefore.length === 0) {
    return new UploadError({
      en: 'The header contains an unclosed or misplaced quotation mark',
      es: 'El encabezado contiene una comilla sin cerrar o mal colocada',
      fr: "L'en-tête contient un guillemet non fermé ou mal placé"
    });
  }
  const rowNumber = linesBefore.length - (isSampleRow(linesBefore[1]) ? 1 : 0);
  return new UploadError({
    en: `Row ${rowNumber} contains an unclosed or misplaced quotation mark`,
    es: `La fila ${rowNumber} contiene una comilla sin cerrar o mal colocada`,
    fr: `La ligne ${rowNumber} contient un guillemet non fermé ou mal placé`
  });
}

/** Reads each row of a CSV against an instrument's fields, which each zod major interprets in its own way. */
async function processRows<TField>(
  input: File,
  {
    interpretCell,
    schema,
    shape
  }: {
    interpretCell: (field: TField, entry: string) => unknown;
    schema: z3.AnyZodObject | z4.ZodObject;
    shape: { [column: string]: TField };
  }
): Promise<FormTypes.Data[]> {
  const text = await readText(input);
  const parseResultCsv = parse<string[]>(text, CSV_OPTIONS);

  // `UndetectableDelimiter` is harmless: Papa Parse falls back to a comma, and a file it is wrong for
  // has no column by the name of its header. What is left is a `Quotes` error, always reported with a row.
  const quotingError = parseResultCsv.errors.find(({ code }) => code !== 'UndetectableDelimiter');
  if (quotingError) {
    throw quotationMarkError(text, quotingError.row!);
  }

  const [headers, ...dataLines] = parseResultCsv.data satisfies string[][] as [string[], ...string[][]];

  if (!dataLines?.[0]) {
    throw new UploadError({
      en: 'CSV does not contain any rows of data',
      es: 'El archivo CSV no contiene ninguna fila de datos',
      fr: 'Le fichier CSV ne contient aucune ligne de données'
    });
  }

  const columnNames = headers.map((header) => header.trim());
  const columns = columnNames.map((key, i) => {
    const field = shape[key];
    if (field === undefined) {
      throw new UploadError({
        en: `Schema value at column ${i} is not defined. Check whether the column was edited or deleted from the original template.`,
        es: `El valor del esquema en la columna ${i} no está definido. Compruebe si la columna se modificó o se eliminó de la plantilla original.`,
        fr: `La valeur du schéma à la colonne ${i} n'est pas définie. Vérifiez si la colonne a été modifiée ou supprimée du modèle d'origine.`
      });
    }
    if (columnNames.indexOf(key) !== i) {
      throw new UploadError({
        en: `Column '${key}' appears more than once in the header`,
        es: `La columna '${key}' aparece más de una vez en el encabezado`,
        fr: `La colonne '${key}' apparaît plus d'une fois dans l'en-tête`
      });
    }
    return { field, key };
  });

  let rowNumber = 1;

  const regexResultSubject = nonVisibleCharChecker(dataLines[0][0]);
  const regexResultDate = nonVisibleCharChecker(dataLines[0][1]);

  if (regexResultSubject !== null) {
    const charCode = regexResultSubject[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
    throw new UploadError({
      en: `Subject ID at row ${rowNumber} contains non-visible characters (U+${charCode})`,
      es: `El identificador del sujeto en la fila ${rowNumber} contiene caracteres no visibles (U+${charCode})`,
      fr: `L'ID du sujet à la ligne ${rowNumber} contient des caractères non visibles (U+${charCode})`
    });
  }
  if (regexResultDate !== null) {
    const charCode = regexResultDate[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
    throw new UploadError({
      en: `Date at row ${rowNumber} contains non-visible characters (U+${charCode})`,
      es: `La fecha en la fila ${rowNumber} contiene caracteres no visibles (U+${charCode})`,
      fr: `La date à la ligne ${rowNumber} contient des caractères non visibles (U+${charCode})`
    });
  }

  //remove sample data if included remove any mongolian vowel separators
  if (isSampleRow(dataLines[0])) {
    dataLines.shift();
  }

  const result: FormTypes.Data[] = [];

  for (const elements of dataLines) {
    const extraValue = elements.slice(columns.length).find((cell) => cell.trim() !== '');
    if (extraValue !== undefined) {
      throw new UploadError({
        en: `Row ${rowNumber} has a value past the last column: '${extraValue.trim()}'. A value that contains the column separator must be in quotation marks`,
        es: `La fila ${rowNumber} tiene un valor después de la última columna: '${extraValue.trim()}'. Un valor que contiene el separador de columnas debe ir entre comillas`,
        fr: `La ligne ${rowNumber} a une valeur après la dernière colonne : '${extraValue.trim()}'. Une valeur qui contient le séparateur de colonnes doit être entre guillemets`
      });
    }
    const jsonLine: { [key: string]: unknown } = {};
    for (const [i, { field, key }] of columns.entries()) {
      const cell = elements[i];
      const rawValue = cell === undefined ? '' : cell.trim();

      //Check for non visible char in every row, return error if present
      const nonVisibleChars = nonVisibleCharChecker(rawValue);
      if (nonVisibleChars !== null) {
        const charCode = nonVisibleChars[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
        throw new UploadError({
          en: `Value at row ${rowNumber} and column '${key}' contains non-visible characters (U+${charCode})`,
          es: `El valor en la fila ${rowNumber} y la columna '${key}' contiene caracteres no visibles (U+${charCode})`,
          fr: `La valeur à la ligne ${rowNumber} et colonne '${key}' contient des caractères non visibles (U+${charCode})`
        });
      }

      try {
        const value = interpretCell(field, rawValue);
        if (key === 'date' && value instanceof Date && isFutureCollectionDate(value)) {
          throw new UploadError({
            en: `Date is in the future: '${rawValue}'`,
            es: `La fecha está en el futuro: '${rawValue}'`,
            fr: `La date est dans le futur : '${rawValue}'`
          });
        }
        jsonLine[key] = value;
      } catch (error: unknown) {
        if (error instanceof UploadError) {
          throw locateUploadError(error, { column: key, row: rowNumber });
        }
        console.error(error);
        throw new UploadError({
          en: `Could not parse the CSV file`,
          es: `Error al analizar el archivo CSV`,
          fr: `Erreur d'analyse du fichier CSV`
        });
      }
    }
    // A preprocessor may change the value it is given, so it is given a copy of what is sent.
    const zodCheck = schema.safeParse(structuredClone(jsonLine));
    if (!zodCheck.success) {
      console.error(zodCheck.error.issues);
      console.error(`Failed to parse data: ${JSON.stringify(jsonLine)}`);
      throw new UploadError({
        en: 'Schema parsing failed: refer to the browser console for further details',
        es: 'Error al analizar el esquema: consulte la consola del navegador para obtener más detalles',
        fr: `Échec de l'analyse du schéma : reportez-vous à la console du navigateur pour plus de détails`
      });
    }
    // The API parses the row again, so sending `zodCheck.data` would apply each transform twice.
    result.push(jsonLine as FormTypes.Data);
    rowNumber++;
  }
  return result;
}

function assertNoReservedField(schema: { shape: object }) {
  const reservedName = INTERNAL_HEADERS.find((name) => name in schema.shape);
  if (reservedName !== undefined) {
    throw new UploadError({
      en: `This instrument cannot be uploaded to, because its field '${reservedName}' has the same name as a column that every upload has`,
      es: `No se pueden cargar datos para este instrumento, porque su campo '${reservedName}' tiene el mismo nombre que una columna que toda carga incluye`,
      fr: `Il est impossible de téléverser des données pour cet instrument, car son champ '${reservedName}' porte le même nom qu'une colonne présente dans tout téléversement`
    });
  }
}

function getTemplateFilename(instrumentInternal: AnyUnilingualFormInstrument['internal']) {
  return `${instrumentInternal.name}_${instrumentInternal.edition}_template.csv`;
}

export namespace Zod3 {
  type ZodTypeName = Extract<`${z3.ZodFirstPartyTypeKind}`, (typeof ZOD_TYPE_NAMES)[number]>;

  type RequiredZodTypeName = Exclude<ZodTypeName, 'ZodEffects' | 'ZodOptional'>;

  type AnyZodTypeDef = z3.ZodTypeDef & { typeName: ZodTypeName };

  type ZodObjectArrayDef = z3.ZodArrayDef & { type: z3.AnyZodObject };

  type OptionZodTypeName = Extract<RequiredZodTypeName, 'ZodEnum' | 'ZodLiteral' | 'ZodNativeEnum' | 'ZodUnion'>;

  export type ZodTypeNameResult =
    | {
        enumValues: readonly LiteralOption[];
        isOptional: boolean;
        typeName: OptionZodTypeName;
      }
    | {
        enumValues?: readonly string[];
        isOptional: boolean;
        multiKeys?: string[];
        multiValues?: ZodTypeNameResult[];
        typeName: Exclude<RequiredZodTypeName, 'ZodRecord' | OptionZodTypeName>;
      }
    | {
        isOptional: boolean;
        recordKeys: null | readonly string[];
        recordValue: ZodTypeNameResult;
        typeName: 'ZodRecord';
      };

  const RECORD_VALUE_TYPE_NAMES: readonly RequiredZodTypeName[] = [
    'ZodEnum',
    'ZodLiteral',
    'ZodNativeEnum',
    'ZodNumber',
    'ZodUnion'
  ];

  function isZodEffects(value: unknown): value is z3.ZodEffects<z3.ZodType> {
    return isObjectLike(value) && value.constructor.name === 'ZodEffects';
  }

  function isZodEffectsObject(value: unknown): value is z3.ZodEffects<z3.AnyZodObject> {
    return isZodEffects(value) && isZodObject(value.innerType());
  }

  function isZodObject(value: unknown): value is z3.AnyZodObject {
    return isObjectLike(value) && value.constructor.name === 'ZodObject';
  }

  function hasTypeName(value: unknown): value is { typeName: string } {
    return isPlainObject(value) && typeof value.typeName === 'string';
  }

  function isZodTypeDef(value: unknown): value is AnyZodTypeDef {
    return isPlainObject(value) && ZOD_TYPE_NAMES.includes(value.typeName as ZodTypeName);
  }

  function isZodOptionalDef(def: AnyZodTypeDef): def is z3.ZodOptionalDef<z3.ZodTypeAny> {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodOptional;
  }

  function isZodEnumDef(def: AnyZodTypeDef): def is z3.ZodEnumDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodEnum;
  }

  function isZodNativeEnumDef(def: AnyZodTypeDef): def is z3.ZodNativeEnumDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodNativeEnum;
  }

  function isZodLiteralDef(def: AnyZodTypeDef): def is z3.ZodLiteralDef<unknown> {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodLiteral;
  }

  function isZodUnionDef(def: AnyZodTypeDef): def is z3.ZodUnionDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodUnion;
  }

  function isZodRecordDef(def: AnyZodTypeDef): def is z3.ZodRecordDef<z3.ZodTypeAny> {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodRecord;
  }

  function isZodStringDef(def: AnyZodTypeDef): def is z3.ZodStringDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodString;
  }

  function isZodSetDef(def: AnyZodTypeDef): def is z3.ZodSetDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodSet;
  }

  function isZodArrayDef(def: AnyZodTypeDef): def is z3.ZodArrayDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodArray;
  }

  function isZodObjectArrayDef(def: AnyZodTypeDef): def is ZodObjectArrayDef {
    return isZodArrayDef(def) && isZodObject(def.type);
  }

  function isZodEffectsDef(def: AnyZodTypeDef): def is z3.ZodEffectsDef {
    return def.typeName === z3.ZodFirstPartyTypeKind.ZodEffects;
  }

  function literalValueOfUnionOption(option: z3.ZodTypeAny): LiteralOption {
    const def: unknown = option._def;
    if (!(isZodTypeDef(def) && isZodLiteralDef(def))) {
      throw nonLiteralUnionError();
    }
    return toLiteralOption(def.value);
  }

  function recordKeysOf(keyType: z3.ZodTypeAny): null | readonly string[] {
    const def: unknown = keyType._def;
    if (isZodTypeDef(def) && isZodEnumDef(def)) {
      return def.values;
    } else if (isZodTypeDef(def) && isZodStringDef(def)) {
      return null;
    }
    throw unsupportedRecordKeyError();
  }

  function recordValueOf(valueType: z3.ZodTypeAny): ZodTypeNameResult {
    const result = getZodTypeName(valueType);
    if (!RECORD_VALUE_TYPE_NAMES.includes(result.typeName)) {
      throw unsupportedRecordValueError(result.typeName);
    }
    return result;
  }

  function interpretZodArray(def: ZodObjectArrayDef, isOptional?: boolean): ZodTypeNameResult {
    const listOfZodElements: ZodTypeNameResult[] = [];
    const listOfZodKeys: string[] = [];

    const shape = def.type.shape as { [key: string]: z3.ZodTypeAny };

    for (const [key, insideType] of Object.entries(shape)) {
      listOfZodElements.push(getZodTypeName(insideType));
      listOfZodKeys.push(key);
    }
    if (listOfZodElements.length === 0) {
      throw new UploadError({
        en: 'Failure to interpret Zod Object or Array',
        es: 'Error al interpretar el objeto o el arreglo de Zod',
        fr: "Échec de l'interprétation de l'objet ou du tableau Zod"
      });
    }
    return {
      isOptional: Boolean(isOptional),
      multiKeys: listOfZodKeys,
      multiValues: listOfZodElements,
      typeName: def.typeName
    };
  }

  export function getZodTypeName(schema: z3.ZodTypeAny, isOptional?: boolean): ZodTypeNameResult {
    const def: unknown = schema._def;
    if (!isZodTypeDef(def)) {
      throw UnexpectedZodTypeError.forTypeName(hasTypeName(def) ? def.typeName : undefined);
    } else if (isZodOptionalDef(def)) {
      return getZodTypeName(def.innerType, true);
    } else if (isZodEffectsDef(def)) {
      return getZodTypeName(def.schema, isOptional);
    } else if (isZodEnumDef(def)) {
      return {
        enumValues: def.values,
        isOptional: Boolean(isOptional),
        typeName: def.typeName
      };
    } else if (isZodNativeEnumDef(def)) {
      return {
        enumValues: enumLikeValues(def.values),
        isOptional: Boolean(isOptional),
        typeName: def.typeName
      };
    } else if (isZodLiteralDef(def)) {
      return {
        enumValues: [toLiteralOption(def.value)],
        isOptional: Boolean(isOptional),
        typeName: def.typeName
      };
    } else if (isZodUnionDef(def)) {
      return {
        enumValues: def.options.map(literalValueOfUnionOption),
        isOptional: Boolean(isOptional),
        typeName: def.typeName
      };
    } else if (isZodRecordDef(def)) {
      return {
        isOptional: Boolean(isOptional),
        recordKeys: recordKeysOf(def.keyType),
        recordValue: recordValueOf(def.valueType),
        typeName: def.typeName
      };
    } else if (isZodObjectArrayDef(def)) {
      return interpretZodArray(def, isOptional);
    } else if (isZodSetDef(def)) {
      const innerDef: unknown = def.valueType._def;
      if (!isZodTypeDef(innerDef)) {
        throw new UploadError({
          en: 'Invalid inner type: ZodSet value type must have a valid type definition',
          es: 'Tipo interno no válido: el tipo de valor de ZodSet debe tener una definición de tipo válida',
          fr: 'Type interne invalide : le type de valeur ZodSet doit avoir une définition de type valide'
        });
      }
      if (isZodEnumDef(innerDef)) {
        return {
          enumValues: innerDef.values,
          isOptional: Boolean(isOptional),
          typeName: def.typeName
        };
      }
    }
    return {
      isOptional: Boolean(isOptional),
      typeName: def.typeName satisfies ZodTypeName as Exclude<RequiredZodTypeName, 'ZodRecord' | OptionZodTypeName>
    };
  }

  export function generateSampleData(result: ZodTypeNameResult): string {
    const { isOptional, typeName } = result;
    switch (typeName) {
      case 'ZodBoolean':
        return formatOptionalEntry('true/false', isOptional);
      case 'ZodDate':
        return formatOptionalEntry('yyyy-mm-dd', isOptional);
      case 'ZodEnum':
      case 'ZodLiteral':
      case 'ZodNativeEnum':
      case 'ZodUnion':
        return formatOptionalEntry(formatOptions(result.enumValues), isOptional);
      case 'ZodNumber':
        return formatOptionalEntry('number', isOptional);
      case 'ZodRecord':
        return formatOptionalEntry(
          formatRecordSample(result.recordKeys, generateSampleData(result.recordValue)),
          isOptional
        );
      case 'ZodSet':
        try {
          if (result.enumValues) {
            return formatOptionalEntry(`SET(${result.enumValues.join('/')}, ...)`, isOptional);
          }
          return formatOptionalEntry('SET(a,b,c)', isOptional);
        } catch {
          throw new UploadError({
            en: `Failed to generate sample data for ZodSet`,
            es: `Error al generar datos de ejemplo para ZodSet`,
            fr: `Échec de la génération de données d'exemple pour ZodSet`
          });
        }
      case 'ZodString':
        return formatOptionalEntry('string', isOptional);
      case 'ZodArray':
      case 'ZodObject':
        try {
          const { multiKeys, multiValues } = result;
          let multiString = 'RECORD_ARRAY( ';
          if (!(multiValues && multiKeys)) {
            throw new UploadError({
              en: 'Record array is empty or does not exist',
              es: 'El arreglo de registros está vacío o no existe',
              fr: "Le tableau d'enregistrements est vide ou n'existe pas"
            });
          }
          for (let i = 0; i < multiValues.length; i++) {
            const inputData = multiValues[i]!;
            if (i === multiValues.length - 1 && multiValues[i] !== undefined) {
              multiString += `${multiKeys[i]}:${generateSampleData(inputData)}`;
            } else {
              multiString += `${multiKeys[i]}:${generateSampleData(inputData)},`;
            }
          }
          multiString += ';)';
          return multiString;
        } catch (e) {
          throw new UploadError({
            en: `Invalid record array error${e instanceof UploadError ? `: ${e.description.en}` : ''}`,
            es: `Error de arreglo de registros no válido${e instanceof UploadError ? `: ${e.description.es ?? e.description.en}` : ''}`,
            fr: `Erreur de tableau d'enregistrements invalide${
              e instanceof UploadError ? ` : ${e.description.fr}` : ''
            }`
          });
        }
    }
  }

  function interpretZodConvertResult(convertResult: ZodTypeNameResult, entry: string): unknown {
    if (entry === '' && convertResult.isOptional) {
      return undefined;
    }
    const { typeName } = convertResult;
    switch (typeName) {
      case 'ZodArray':
      case 'ZodObject': {
        const { multiKeys, multiValues } = convertResult;
        if (!multiKeys || !multiValues) {
          throw new UploadError({
            en: 'Record array keys or values do not exist',
            es: 'Las claves o los valores del arreglo de registros no existen',
            fr: "Les clés ou valeurs du tableau d'enregistrements n'existent pas"
          });
        }

        return extractRecordArrayEntry(entry).map((parsedRecord) => {
          const result: { [key: string]: unknown } = {};
          multiKeys.forEach((key, index) => {
            const rawValue = parsedRecord[key];
            if (rawValue !== undefined) {
              result[key] = interpretZodConvertResult(multiValues[index]!, rawValue);
            }
          });
          return result;
        });
      }

      case 'ZodBoolean':
        return parseBooleanEntry(entry);
      case 'ZodDate':
        return parseDateEntry(entry);
      case 'ZodEnum':
      case 'ZodLiteral':
      case 'ZodNativeEnum':
      case 'ZodUnion':
        return parseOptionEntry(entry, convertResult.enumValues);
      case 'ZodNumber':
        return parseNumberEntry(entry);
      case 'ZodRecord':
        return parseRecordEntry(entry, convertResult.recordKeys, (value) => {
          return interpretZodConvertResult(convertResult.recordValue, value);
        });
      case 'ZodSet':
        return parseSetEntry(entry);
      case 'ZodString':
        return entry;
    }
  }

  export function createUploadTemplateCSV(
    instrumentSchema: z3.ZodType<FormTypes.Data>,
    instrumentInternal: AnyUnilingualFormInstrument['internal']
  ) {
    if (!(isZodObject(instrumentSchema) || isZodEffectsObject(instrumentSchema))) {
      throw new UploadError({
        en: 'Validation schema for this instrument is invalid',
        es: 'El esquema de validación de este instrumento no es válido',
        fr: 'Le schéma de validation de cet instrument est invalide'
      });
    }
    const def = instrumentSchema._def;
    const shape = (def.typeName === z3.ZodFirstPartyTypeKind.ZodObject ? def.shape() : def.schema._def.shape()) as {
      [key: string]: z3.ZodTypeAny;
    };

    assertNoReservedField({ shape });
    const columnNames = Object.keys(shape);
    const csvColumns = INTERNAL_HEADERS.concat(columnNames);
    const sampleData = [...INTERNAL_HEADERS_SAMPLE_DATA];

    for (const col of columnNames) {
      sampleData.push(sampleDataForColumn(col, () => generateSampleData(getZodTypeName(shape[col]!))));
    }

    return {
      content: unparse([csvColumns, sampleData]),
      filename: getTemplateFilename(instrumentInternal)
    };
  }

  export async function processInstrumentCSV(
    input: File,
    instrument: AnyUnilingualFormInstrument
  ): Promise<FormTypes.Data[]> {
    const instrumentSchema = instrument.validationSchema as z3.AnyZodObject;
    let shape: { [key: string]: z3.ZodTypeAny };

    let instrumentSchemaWithInternal: z3.AnyZodObject;
    const instrumentSchemaDef: unknown = instrumentSchema._def;
    if (isZodTypeDef(instrumentSchemaDef) && isZodEffectsDef(instrumentSchemaDef)) {
      if (!isZodObject(instrumentSchemaDef.schema)) {
        throw new UploadError({
          en: 'Invalid instrument schema',
          es: 'Esquema de instrumento no válido',
          fr: "Schéma d'instrument invalide"
        });
      }
      assertNoReservedField(instrumentSchemaDef.schema);
      instrumentSchemaWithInternal = instrumentSchemaDef.schema.extend({
        date: z3.date(),
        subjectID: z3.string().regex(SUBJECT_ID_REGEX)
      });
      shape = (instrumentSchemaWithInternal._def as z3.ZodObjectDef).shape();
    } else {
      assertNoReservedField(instrumentSchema);
      instrumentSchemaWithInternal = instrumentSchema.extend({
        date: z3.date(),
        subjectID: z3.string().regex(SUBJECT_ID_REGEX)
      });
      shape = instrumentSchemaWithInternal.shape as { [key: string]: z3.ZodTypeAny };
    }

    return processRows(input, {
      interpretCell: (field, entry) => interpretZodConvertResult(getZodTypeName(field), entry),
      schema: instrumentSchemaWithInternal,
      shape
    });
  }
}

export namespace Zod4 {
  type TypeName = Extract<
    z4.core.$ZodTypeDef['type'],
    | 'array'
    | 'boolean'
    | 'date'
    | 'enum'
    | 'literal'
    | 'number'
    | 'object'
    | 'optional'
    | 'record'
    | 'set'
    | 'string'
    | 'union'
  >;

  type BaseZodConvertResult = {
    isOptional: boolean;
    typeName: Exclude<TypeName, 'array' | 'enum' | 'literal' | 'object' | 'record' | 'set' | 'union'>;
  };

  type ArrayZodConvertResult = Merge<
    BaseZodConvertResult,
    {
      innerType: ZodConvertResult;
      typeName: 'array';
    }
  >;

  type EnumZodConvertResult = Merge<
    BaseZodConvertResult,
    {
      enumValues: readonly LiteralOption[];
      typeName: 'enum' | 'literal' | 'union';
    }
  >;

  type ObjectZodConvertResult = Merge<
    BaseZodConvertResult,
    {
      dimensions: {
        [key: string]: ZodConvertResult;
      };
      typeName: 'object';
    }
  >;

  type RecordZodConvertResult = Merge<
    BaseZodConvertResult,
    {
      keys: null | readonly string[];
      typeName: 'record';
      valueType: ZodConvertResult;
    }
  >;

  type SetZodConvertResult = Merge<
    BaseZodConvertResult,
    {
      innerType: ZodConvertResult;
      typeName: 'set';
    }
  >;

  type ZodConvertResult =
    | ArrayZodConvertResult
    | BaseZodConvertResult
    | EnumZodConvertResult
    | ObjectZodConvertResult
    | RecordZodConvertResult
    | SetZodConvertResult;

  const RECORD_VALUE_TYPE_NAMES: readonly TypeName[] = ['enum', 'literal', 'number', 'union'];

  function recordKeysOf(keyType: unknown): null | readonly string[] {
    if (keyType instanceof z4.ZodEnum) {
      return enumLikeValues(keyType.def.entries).map(String);
    } else if (keyType instanceof z4.ZodString) {
      return null;
    }
    throw unsupportedRecordKeyError();
  }

  function recordValueOf(valueType: unknown): ZodConvertResult {
    const result = parseZodSchema(valueType);
    if (!RECORD_VALUE_TYPE_NAMES.includes(result.typeName)) {
      throw unsupportedRecordValueError(result.typeName);
    }
    return result;
  }

  function literalValuesOfUnionOption(option: unknown): LiteralOption[] {
    if (!(option instanceof z4.ZodLiteral)) {
      throw nonLiteralUnionError();
    }
    return option.def.values.map(toLiteralOption);
  }

  function parseZodSchema(schema: unknown, isOptional = false): ZodConvertResult {
    switch (true) {
      case schema instanceof z4.ZodArray:
        return {
          innerType: parseZodSchema(schema.element),
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodObject: {
        const dimensions: { [key: string]: ZodConvertResult } = {};
        Object.entries(schema.shape).forEach(([key, value]) => {
          dimensions[key] = parseZodSchema(value);
        });
        return {
          dimensions,
          isOptional,
          typeName: schema.def.type
        };
      }
      case schema instanceof z4.ZodBoolean:
        return {
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodDate:
        return {
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodEnum:
        return {
          enumValues: enumLikeValues(schema.def.entries),
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodLiteral:
        return {
          enumValues: schema.def.values.map(toLiteralOption),
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodUnion:
        return {
          enumValues: schema.def.options.flatMap(literalValuesOfUnionOption),
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodNumber:
        return {
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodRecord:
        return {
          isOptional,
          keys: recordKeysOf(schema.def.keyType),
          typeName: schema.def.type,
          valueType: recordValueOf(schema.def.valueType)
        };
      case schema instanceof z4.ZodSet:
        return {
          innerType: parseZodSchema(schema.def.valueType),
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodString:
        return {
          isOptional,
          typeName: schema.def.type
        };
      case schema instanceof z4.ZodOptional:
        return parseZodSchema(schema.def.innerType, true);
      // `.transform()` pipes a schema into a function, and `z.preprocess()` a function into a schema.
      case schema instanceof z4.ZodPipe:
        return parseZodSchema(schema.def.in instanceof z4.ZodTransform ? schema.def.out : schema.def.in, isOptional);
      default:
        throw UnexpectedZodTypeError.forTypeName((schema as z4.ZodType)?.def?.type);
    }
  }

  function interpretZodConvertResult(convertResult: ZodConvertResult, entry: string): unknown {
    if (entry === '' && convertResult.isOptional) {
      return undefined;
    }
    switch (convertResult.typeName) {
      case 'array':
        return extractRecordArrayEntry(entry).map((parsedRecord) => {
          if (convertResult.innerType.typeName !== 'object') {
            throw new UploadError({
              en: `Unsupported type for innerType of array record '${convertResult.innerType.typeName}': must be 'object'`,
              es: `Tipo no compatible para innerType del arreglo de registros '${convertResult.innerType.typeName}': debe ser 'object'`,
              fr: `Type non pris en charge pour innerType d'enregistrement de tableau '${convertResult.innerType.typeName}' : doit être « objet »`
            });
          }
          const keys = Object.keys(convertResult.innerType.dimensions);
          return mapValues(parsedRecord, (value, key): unknown => {
            if (!keys.includes(key)) {
              throw new UploadError({
                en: `Unknown key '${key}' in RECORD_ARRAY: expected one of ${keys.join('/')}`,
                es: `Clave desconocida '${key}' en RECORD_ARRAY: se esperaba una de ${keys.join('/')}`,
                fr: `Clé inconnue '${key}' dans RECORD_ARRAY : une des clés ${keys.join('/')} était attendue`
              });
            }
            return interpretZodConvertResult(
              (convertResult.innerType as ObjectZodConvertResult).dimensions[key]!,
              value
            );
          });
        });
      case 'boolean':
        return parseBooleanEntry(entry);
      case 'date':
        return parseDateEntry(entry);
      case 'enum':
      case 'literal':
      case 'union':
        return parseOptionEntry(entry, convertResult.enumValues);
      case 'number':
        return parseNumberEntry(entry);
      case 'record':
        return parseRecordEntry(entry, convertResult.keys, (value) => {
          return interpretZodConvertResult(convertResult.valueType, value);
        });
      case 'set':
        return parseSetEntry(entry);
      case 'string':
        return entry;
      default:
        throw UnexpectedZodTypeError.forTypeName(convertResult.typeName);
    }
  }

  export function generateSampleData(convertResult: ZodConvertResult): string {
    switch (convertResult.typeName) {
      case 'array': {
        return `RECORD_ARRAY(${generateSampleData(convertResult.innerType)}; ...)`;
      }
      case 'boolean':
        return formatOptionalEntry('true/false', convertResult.isOptional);
      case 'date':
        return formatOptionalEntry('yyyy-mm-dd', convertResult.isOptional);
      case 'enum':
      case 'literal':
      case 'union':
        return formatOptionalEntry(formatOptions(convertResult.enumValues), convertResult.isOptional);
      case 'number':
        return formatOptionalEntry('number', convertResult.isOptional);
      case 'object': {
        let output = '';
        const keys = Object.keys(convertResult.dimensions);
        keys.forEach((key, i) => {
          output += `${key}: ${generateSampleData(convertResult.dimensions[key]!)}`;
          if (i !== keys.length - 1) {
            output += ',';
          }
        });
        return output;
      }
      case 'record':
        return formatOptionalEntry(
          formatRecordSample(convertResult.keys, generateSampleData(convertResult.valueType)),
          convertResult.isOptional
        );
      case 'set': {
        const innerTypeSample = generateSampleData(convertResult.innerType);
        return formatOptionalEntry(`SET(${innerTypeSample})`, convertResult.isOptional);
      }
      case 'string':
        return formatOptionalEntry('string', convertResult.isOptional);
      default:
        throw UnexpectedZodTypeError.forTypeName(convertResult.typeName);
    }
  }

  export function createUploadTemplateCSV(
    instrumentSchema: z4.ZodType<FormTypes.Data>,
    instrumentInternal: AnyUnilingualFormInstrument['internal']
  ) {
    if (!(instrumentSchema instanceof z4.ZodObject)) {
      throw new UploadError({
        en: 'Expected schema to be instance of ZodObject',
        es: 'Se esperaba que el esquema fuera una instancia de ZodObject',
        fr: 'Le schéma attendu doit être une instance de ZodObject'
      });
    }

    assertNoReservedField(instrumentSchema);
    const csvColumns = [...INTERNAL_HEADERS];
    const sampleData = [...INTERNAL_HEADERS_SAMPLE_DATA];

    Object.entries(instrumentSchema.shape).forEach(([key, subschema]) => {
      csvColumns.push(key);
      sampleData.push(sampleDataForColumn(key, () => generateSampleData(parseZodSchema(subschema))));
    });

    return {
      content: unparse([csvColumns, sampleData]),
      filename: getTemplateFilename(instrumentInternal)
    };
  }

  export async function processInstrumentCSV(
    input: File,
    instrument: AnyUnilingualFormInstrument
  ): Promise<FormTypes.Data[]> {
    if (!(instrument.validationSchema instanceof z4.ZodObject)) {
      throw new UploadError({
        en: 'Expected schema to be instance of ZodObject',
        es: 'Se esperaba que el esquema fuera una instancia de ZodObject',
        fr: 'Le schéma attendu doit être une instance de ZodObject'
      });
    }

    assertNoReservedField(instrument.validationSchema);
    const instrumentSchema = instrument.validationSchema.extend({
      date: z4.date(),
      subjectID: z4.string().regex(SUBJECT_ID_REGEX)
    });

    return processRows(input, {
      interpretCell: (field, entry) => interpretZodConvertResult(parseZodSchema(field), entry),
      schema: instrumentSchema,
      shape: instrumentSchema.shape
    });
  }
}

export function createUploadTemplateCSV(instrument: AnyUnilingualFormInstrument) {
  const instrumentSchema = instrument.validationSchema;
  if (isZodType(instrumentSchema, { version: 4 })) {
    return Zod4.createUploadTemplateCSV(instrumentSchema, instrument.internal);
  }
  return Zod3.createUploadTemplateCSV(instrumentSchema, instrument.internal);
}

export function processInstrumentCSV(input: File, instrument: AnyUnilingualFormInstrument) {
  const instrumentSchema = instrument.validationSchema;
  if (isZodType(instrumentSchema, { version: 4 })) {
    return Zod4.processInstrumentCSV(input, instrument);
  }
  return Zod3.processInstrumentCSV(input, instrument);
}

export function reformatInstrumentData({
  currentGroup,
  currentUsername,
  data,
  instrument
}: {
  currentGroup: null | TokenGroup;
  currentUsername?: null | string;
  data: FormTypes.Data[];
  instrument: UnilingualInstrumentInfo;
}): UploadInstrumentRecordsData {
  const recordsList: { data: Json; date: Date; subjectId: string }[] = [];
  for (const dataInfo of data) {
    const { date: dataDate, subjectID: dataSubjectId, ...restOfData } = dataInfo;
    const createdRecord = {
      data: restOfData as Json,
      date: dataDate as Date,
      subjectId: toStoredSubjectId(dataSubjectId as string, {
        groupName: currentGroup?.name ?? 'root'
      })
    };
    recordsList.push(createdRecord);
  }
  const reformatForSending: UploadInstrumentRecordsData = {
    groupId: currentGroup?.id,
    instrumentId: instrument.id,
    records: recordsList,
    username: currentUsername ?? undefined
  };
  return reformatForSending;
}

/**
 * Positions of the rows that repeat an earlier row of the same upload, in subject, date and data. The
 * first occurrence of each row is not listed, so dropping the listed rows keeps one copy of each.
 */
export function findRepeatedRowIndexes(records: UploadInstrumentRecordsData['records']): number[] {
  const seenFingerprints = new Set<string>();
  return records.flatMap((record, index) => {
    const fingerprint = computeRecordFingerprint(record);
    if (seenFingerprints.has(fingerprint)) {
      return [index];
    }
    seenFingerprints.add(fingerprint);
    return [];
  });
}

/**
 * The CSV page hands over parsed `Date`s and `Set`s that plain JSON would flatten. `replacer` tags
 * them, so the API's reviver can restore them before validating.
 */
export function serializeUploadRecords(
  records: UploadInstrumentRecordsData['records']
): UploadInstrumentRecordsData['records'] {
  return records.map((record) => ({
    ...record,
    data: JSON.parse(JSON.stringify(record.data, replacer)) as Json
  }));
}

export { UploadError };
