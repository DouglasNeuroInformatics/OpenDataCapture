import { toBasicISOString, toLocalISOString } from '@douglasneuroinformatics/libjs';
import type { LocalizedText } from '@opendatacapture/react-core';
import type { BulkAssignmentFailure } from '@opendatacapture/schemas/assignment';
import { $Sex } from '@opendatacapture/schemas/subject';
import {
  generateSubjectHash,
  inferSubjectIdentificationMethod,
  removeSubjectIdScope,
  toStoredSubjectId
} from '@opendatacapture/subject-utils';
import Papa from 'papaparse';
import type { WorkBook } from 'xlsx';

import { getExpiryDay } from './assignment-expiry';

/**
 * Parsing, subject-id resolution and export for the bulk remote assignment wizard.
 *
 * Everything here is pure and browser-only by design. Personal information supplied by the user is
 * resolved to a subject id in this module and never leaves it: only the derived ids are handed to
 * the caller, so nothing upstream can put a name or a date of birth into a request, a log line or a
 * toast.
 */

/** Refused before reading, so a mistaken multi-hundred-megabyte selection cannot lock up the tab. */
const MAX_FILE_SIZE_BYTES = 5_000_000;

const MAX_PREVIEW_ROWS = 4;

type CanonicalField = 'dateOfBirth' | 'email' | 'firstName' | 'lastName' | 'sex' | 'subjectId';

/**
 * Header aliases, English and French. Compared after normalization, so only meaningful spelling
 * differences need to appear here - case, accents, punctuation and spacing are handled by
 * `normalizeHeader`.
 */
const FIELD_ALIASES: { [K in CanonicalField]: string[] } = {
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate', 'datedenaissance', 'ddn', 'naissance'],
  email: ['email', 'emailaddress', 'courriel', 'correo', 'mail'],
  firstName: ['firstname', 'givenname', 'prenom', 'first'],
  lastName: ['lastname', 'surname', 'familyname', 'nom', 'nomdefamille', 'last'],
  sex: ['sex', 'gender', 'sexe', 'genre'],
  subjectId: ['subjectid', 'id', 'identifier', 'subject', 'participantid', 'identifiant', 'idsujet', 'sujet']
};

const FIELD_LABELS: { [K in CanonicalField]: LocalizedText } = {
  dateOfBirth: { en: 'Date of Birth', es: 'Fecha de nacimiento', fr: 'Date de naissance' },
  email: { en: 'Email', es: 'Correo electrónico', fr: 'Courriel' },
  firstName: { en: 'First Name', es: 'Nombre', fr: 'Prénom' },
  lastName: { en: 'Last Name', es: 'Apellido', fr: 'Nom' },
  sex: { en: 'Sex at Birth', es: 'Sexo al nacer', fr: 'Sexe à la naissance' },
  subjectId: { en: 'Subject ID', es: 'Identificador del sujeto', fr: 'Identifiant du sujet' }
};

const SEX_ALIASES: { [key: string]: 'FEMALE' | 'MALE' } = {
  f: 'FEMALE',
  female: 'FEMALE',
  feminin: 'FEMALE',
  femme: 'FEMALE',
  homme: 'MALE',
  m: 'MALE',
  male: 'MALE',
  masculin: 'MALE'
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The outcome of looking an identifier up among a group's subjects. Ambiguous is kept apart from
 * unknown because the two are different mistakes: one identifier is too short to name anybody in
 * particular, the other names somebody this group does not have.
 */
type SubjectIdMatch = { id: string; kind: 'MATCH' } | { kind: 'AMBIGUOUS' } | { kind: 'UNKNOWN' };

/**
 * How much of a hash a file has to give, in place of all of it: as much as the app displays by default.
 * A group can display less, but fewer characters can match a hash by chance: among 1,000 hashes, about
 * 1 in 66 unrelated four-digit numbers is the start of one.
 */
const MIN_HASH_PREFIX_LENGTH = 9;

/** What a file has to write for its identifiers to match, for a user whose rows did not. */
const SUBJECT_ID_SPELLING_HINT: LocalizedText = {
  en: `Write a custom identifier in full, with its prefix if it comes from another group, such as root$P10. Write at least the first ${MIN_HASH_PREFIX_LENGTH} characters of any other identifier.`,
  es: `Escriba completo un identificador personalizado, con su prefijo si procede de otro grupo, como root$P10. De cualquier otro identificador, escriba al menos los primeros ${MIN_HASH_PREFIX_LENGTH} caracteres.`,
  fr: `Écrivez un identifiant personnalisé en entier, avec son préfixe s'il provient d'un autre groupe, comme root$P10. Pour tout autre identifiant, écrivez au moins les ${MIN_HASH_PREFIX_LENGTH} premiers caractères.`
};

/**
 * Match an identifier written in a file to one of the group's subjects.
 *
 * A custom identifier has to match in full, because nothing tells the start of one from another that
 * is complete: `P1` may be a subject of its own beside `P10`. A hash can match by its start, because
 * the app displays it shortened and a user copies it from there.
 */
function matchKnownSubjectId(
  value: string,
  { groupName, knownSubjectIds }: { groupName: string; knownSubjectIds: string[] }
): SubjectIdMatch {
  const stored = toStoredSubjectId(value, { groupName });
  // The value itself too, for a custom identifier the API stored without a scope.
  let matches = knownSubjectIds.filter((id) => id === stored || id === value);
  if (matches.length === 0 && value.length >= MIN_HASH_PREFIX_LENGTH) {
    matches = knownSubjectIds.filter((id) => {
      return inferSubjectIdentificationMethod(id) !== 'CUSTOM_ID' && id.startsWith(value);
    });
  }
  if (matches.length > 1) {
    return { kind: 'AMBIGUOUS' };
  }
  return matches[0] ? { id: matches[0], kind: 'MATCH' } : { kind: 'UNKNOWN' };
}

/**
 * A subject's identifier as a file should write it to be matched back to that subject: as the app
 * shows it, unless its scope is not this group's, such as one from a session started without a group.
 */
function toWritableSubjectId(subjectId: string, { groupName }: { groupName: string }): string {
  const unscopedId = removeSubjectIdScope(subjectId);
  return toStoredSubjectId(unscopedId, { groupName }) === subjectId ? unscopedId : subjectId;
}

type BulkParseError = {
  message: LocalizedText;
  /** 1-based index of the offending row as the user sees it in their file, when it is row-specific. */
  row?: number;
};

const NO_COLUMNS_ERROR: BulkParseError = {
  message: {
    en: 'No columns were found. The first row must contain column headers.',
    es: 'No se encontraron columnas. La primera fila debe contener los encabezados de las columnas.',
    fr: "Aucune colonne n'a été trouvée. La première ligne doit contenir les en-têtes des colonnes."
  }
};

const NO_DATA_ROWS_ERROR: BulkParseError = {
  message: {
    en: 'The file contains headers but no data rows.',
    es: 'El archivo contiene encabezados, pero ninguna fila de datos.',
    fr: 'Le fichier contient des en-têtes, mais aucune ligne de données.'
  }
};

type BulkSourceMode = 'ID' | 'PII';

type BulkParseResult = {
  headers: string[];
  /** Canonical field for each column, by header. Absent means the column is ignored. */
  mapping: Partial<{ [key: string]: CanonicalField }>;
  mode: BulkSourceMode;
  /** The first few rows, for the mapping preview. Raw values - never send these anywhere. */
  preview: { [key: string]: string }[];
  rows: { [key: string]: string }[];
};

/**
 * Strip everything that is not a letter or digit, and fold accents, so `Date de naissance`,
 * `DATE_DE_NAISSANCE` and `Date De Naissance` are one header.
 */
function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function isEmptyRow(row: { [key: string]: string }): boolean {
  return Object.values(row).every((value) => value.trim() === '');
}

/**
 * Map each header onto a canonical field. A canonical field may be claimed only once - two columns
 * both looking like a last name is ambiguous, and guessing which one is meant would silently assign
 * the wrong people.
 */
function buildMapping(headers: string[]): {
  errors: BulkParseError[];
  mapping: Partial<{ [key: string]: CanonicalField }>;
} {
  const mapping: Partial<{ [key: string]: CanonicalField }> = {};
  const claimed = new Map<CanonicalField, string>();
  const errors: BulkParseError[] = [];

  for (const header of headers) {
    const normalized = normalizeHeader(header);
    const field = (Object.keys(FIELD_ALIASES) as CanonicalField[]).find((candidate) => {
      return FIELD_ALIASES[candidate].includes(normalized);
    });
    if (!field) {
      continue;
    }
    const existing = claimed.get(field);
    if (existing) {
      errors.push({
        message: {
          en: `Columns "${existing}" and "${header}" both map to ${FIELD_LABELS[field].en}`,
          es: `Las columnas "${existing}" y "${header}" corresponden al mismo campo: ${FIELD_LABELS[field].es}`,
          fr: `Les colonnes « ${existing} » et « ${header} » correspondent au même champ : ${FIELD_LABELS[field].fr}`
        }
      });
      continue;
    }
    claimed.set(field, header);
    mapping[header] = field;
  }
  return { errors, mapping };
}

function detectMode(mapping: Partial<{ [key: string]: CanonicalField }>): BulkSourceMode | null {
  const fields = new Set(Object.values(mapping));
  if (fields.has('subjectId')) {
    return 'ID';
  }
  if (fields.has('firstName') && fields.has('lastName') && fields.has('dateOfBirth') && fields.has('sex')) {
    return 'PII';
  }
  return null;
}

function columnFor(mapping: Partial<{ [key: string]: CanonicalField }>, field: CanonicalField): string {
  return Object.keys(mapping).find((header) => mapping[header] === field)!;
}

/** Shared by every source once it has been reduced to headers and string rows. */
function buildResult(headers: string[], rows: { [key: string]: string }[]): BulkParseResult {
  if (headers.length === 0) {
    throw new BulkParseFailure([NO_COLUMNS_ERROR]);
  }
  const { errors, mapping } = buildMapping(headers);
  const mode = detectMode(mapping);
  if (!mode) {
    errors.push({
      message: {
        en: 'Could not find a subject ID column, or a complete set of first name, last name, date of birth and sex columns.',
        // `FIELD_ALIASES` holds English and French headers, so Spanish names the ones that work.
        es: 'No se encontró una columna de identificador del sujeto ni un conjunto completo de columnas de nombre, apellido, fecha de nacimiento y sexo. Use estos encabezados: subjectId, o bien firstName, lastName, dateOfBirth y sex.',
        fr: "Aucune colonne d'identifiant n'a été trouvée, ni un ensemble complet de colonnes pour le prénom, le nom, la date de naissance et le sexe."
      }
    });
  }
  if (errors.length > 0) {
    throw new BulkParseFailure(errors);
  }
  const populated = rows.filter((row) => !isEmptyRow(row));
  if (populated.length === 0) {
    throw new BulkParseFailure([NO_DATA_ROWS_ERROR]);
  }
  return {
    headers,
    mapping,
    mode: mode!,
    preview: populated.slice(0, MAX_PREVIEW_ROWS),
    rows: populated
  };
}

/**
 * Name the export by local time rather than UTC, so it matches the clock of whoever downloaded it,
 * and without colons, which a filename cannot carry on Windows.
 */
function resultCsvFilename(now: Date): string {
  return `bulk-remote-assignments-${toLocalISOString(now).slice(0, 19).replaceAll(':', '-')}.csv`;
}

/** The fields of a created assignment that the results export and clipboard table are built from. */
type ResultAssignment = {
  expiresAt: Date | string;
  expiryTimeZone?: null | string;
  instrumentId: string;
  subjectId: string;
  url: string;
};

/**
 * Build the rows the user takes away.
 *
 * When the batch came from a file or a paste, each original row is echoed back with the link added,
 * because a resolved identifier is a hash: without their own columns beside it the user cannot tell
 * which link belongs to which person. One row is emitted per subject per instrument.
 *
 * Note this means the exported file contains whatever personal information the user supplied, next
 * to live assignment links. It is generated in the browser and never uploaded, but it is a sensitive
 * artifact once saved.
 */
function buildResultRows({
  assignments,
  groupName,
  instrumentTitleById,
  sourceRowBySubjectId
}: {
  assignments: ResultAssignment[];
  groupName: string;
  instrumentTitleById: { [instrumentId: string]: string };
  sourceRowBySubjectId?: { [subjectId: string]: { [column: string]: string } };
}): { [key: string]: string }[] {
  return assignments.map((assignment) => ({
    // Subject leads the row: it is what a reader scans down, and it sat buried between the
    // uploaded columns. Not truncated, and written to be matched to the same subject, since this is
    // the value pasted back in to assign again. A spread separates the sorted groups, so this stays
    // first.
    subject: toWritableSubjectId(assignment.subjectId, { groupName }),
    ...sourceRowBySubjectId?.[assignment.subjectId],
    expiresAt: getExpiryDay({ ...assignment, expiresAt: new Date(assignment.expiresAt) }),
    instrument: instrumentTitleById[assignment.instrumentId] ?? assignment.instrumentId,
    url: assignment.url
  }));
}

/**
 * The same rows as the download, tab separated so they paste into a spreadsheet as columns. Built
 * from `buildResultRows` like the file is, so the two cannot drift apart.
 */
function toResultTsv(rows: { [key: string]: string }[]): string {
  return Papa.unparse(rows, { delimiter: '\t', escapeFormulae: true });
}

/** Thrown by every parse and resolve entry point, carrying user-displayable, row-numbered errors. */
class BulkParseFailure extends Error {
  readonly errors: BulkParseError[];

  constructor(errors: BulkParseError[]) {
    super(errors.map(({ message }) => message.en).join('; '));
    this.name = 'BulkParseFailure';
    this.errors = errors;
  }
}

/**
 * What to say about each fault Papa Parse can find, or `null` where the text can still be read.
 *
 * `UndetectableDelimiter` is a warning, not a failure: single-column input - a lone subject ID
 * column, the most common case here - gives Papa Parse nothing to detect, and it correctly defaults
 * to a comma. A row with too few or too many fields is likewise tolerated; it is caught later by the
 * per-field validation, with a row number attached.
 */
const DELIMITED_TEXT_ERRORS: { [K in Papa.ParseError['code']]: LocalizedText | null } = {
  InvalidQuotes: {
    en: 'Trailing quote on quoted field is malformed',
    es: 'Las comillas de cierre de un campo entre comillas no son válidas',
    fr: "Le guillemet fermant d'un champ entre guillemets est mal placé"
  },
  MissingQuotes: {
    en: 'Quoted field unterminated',
    es: 'Falta cerrar las comillas de un campo',
    fr: "Il manque le guillemet fermant d'un champ"
  },
  TooFewFields: null,
  TooManyFields: null,
  UndetectableDelimiter: null
};

/** The header row and the populated data rows of a source, before anything is read from them. */
type SourceTable = {
  headers: string[];
  rows: { [key: string]: string }[];
};

/**
 * Read delimited text into headers and rows. The delimiter is detected by Papa Parse, which covers
 * the comma, tab and semicolon separators a user is likely to paste, and so also covers `.csv` and
 * `.tsv` content.
 */
function readDelimitedText(input: string): SourceTable {
  const parsed = Papa.parse<{ [key: string]: string }>(input.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    transform: (value) => value.trim(),
    transformHeader: (header) => header.trim()
  });
  const errors = parsed.errors.flatMap(({ code, row }) => {
    const message = DELIMITED_TEXT_ERRORS[code];
    // Only a quote error has a message, and Papa Parse always reports one with a row. That row counts
    // the header line from zero, so one is added to number it as the user's file does.
    return message ? [{ message, row: row! + 1 }] : [];
  });
  if (errors.length > 0) {
    throw new BulkParseFailure(errors);
  }
  // Papa Parse always reports the header row as `meta.fields` in header mode; its types mark the field
  // optional only because it is absent when `header` is false.
  return { headers: parsed.meta.fields!, rows: parsed.data.filter((row) => !isEmptyRow(row)) };
}

/** Parse delimited text as a batch of subjects, which requires a usable set of columns. */
function parseDelimitedText(input: string): BulkParseResult {
  const { headers, rows } = readDelimitedText(input);
  return buildResult(headers, rows);
}

/** A spreadsheet cell as the rest of this module wants it: trimmed text, or nothing. */
function cellToString(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  return '';
}

type ZipArchive = { FileIndex: { content: Uint8Array }[] };

/** `xlsx` with its archive reader typed, since its own types declare that as `any`. */
type SpreadsheetModule = Omit<typeof import('xlsx'), 'CFB'> & {
  CFB: {
    read: (bytes: Uint8Array, options: { type: 'array' }) => ZipArchive;
    write: (archive: ZipArchive, options: { fileType: 'zip'; type: 'array' }) => Uint8Array;
  };
};

/** The start of a cell that stores a date as ISO text, such as `<c r="C2" t="d">`. */
const ISO_DATE_CELL = /(<(?:\w+:)?c\b[^>]*\bt\s*=\s*)(["'])d\2/g;

/**
 * Mark each date an .xlsx file stores as ISO text as plain text. SheetJS would convert it through the
 * browser's time zone, after which nothing tells it from a date stored as a count of days.
 */
function markIsoDatesAsText(bytes: Uint8Array, CFB: SpreadsheetModule['CFB']): Uint8Array {
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'PK\u0003\u0004') {
    return bytes;
  }
  const archive = CFB.read(bytes, { type: 'array' });
  let hasIsoDates = false;
  for (const file of archive.FileIndex) {
    const xml = new TextDecoder().decode(file.content);
    const markedXml = xml.replaceAll(ISO_DATE_CELL, '$1$2str$2');
    if (markedXml !== xml) {
      file.content = new TextEncoder().encode(markedXml);
      hasIsoDates = true;
    }
  }
  return hasIsoDates ? CFB.write(archive, { fileType: 'zip', type: 'array' }) : bytes;
}

/**
 * Read the first sheet of a spreadsheet into headers and rows. `xlsx` is imported here rather than
 * at module scope so its cost is paid only by a user who actually selects a workbook.
 *
 * A date cell counts days or holds ISO text, both of which name the same day in every time zone. The
 * `Date` that `cellDates` makes of them does not, so that read only tells which cells are dates.
 */
async function readWorkbook(file: File): Promise<SourceTable> {
  assertFileSize(file);
  const xlsx: SpreadsheetModule = await import('xlsx');
  let workbook: WorkBook;
  let workbookWithDates: WorkBook;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    workbook = xlsx.read(markIsoDatesAsText(bytes, xlsx.CFB), { type: 'array' });
    workbookWithDates = xlsx.read(bytes, { cellDates: true, type: 'array' });
  } catch {
    throw new BulkParseFailure([
      {
        message: {
          en: 'The file could not be read as a workbook. It may be corrupt or unsupported.',
          es: 'No se pudo leer el archivo como un libro de Excel. Puede estar dañado o no ser compatible.',
          fr: "Le fichier n'a pas pu être lu comme un classeur. Il est peut-être corrompu ou non pris en charge."
        }
      }
    ]);
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new BulkParseFailure([
      {
        message: {
          en: 'The workbook contains no sheets.',
          es: 'El libro de Excel no contiene ninguna hoja.',
          fr: 'Le classeur ne contient aucune feuille.'
        }
      }
    ]);
  }
  const date1904 = workbook.Workbook?.WBProps?.date1904;
  const dateToString = (value: unknown) => {
    if (typeof value !== 'number') {
      return cellToString(value).slice(0, 'yyyy-mm-dd'.length);
    }
    // Excel also counts a 29 February 1900 that never was, so its earlier dates come out a day early here,
    // as they do in LibreOffice and Google Sheets.
    const dayCount = Math.floor(value);
    const date = new Date(date1904 ? Date.UTC(1904, 0, 1 + dayCount) : Date.UTC(1899, 11, 30 + dayCount));
    // A number past the last date a workbook can hold is something else, such as an identifier.
    return date.getTime() <= Date.UTC(9999, 11, 31) ? toBasicISOString(date) : cellToString(value);
  };
  // `raw: true` keeps a number as it is stored, rather than as its cell displays it, like "1,001".
  const toRows = ({ Sheets }: WorkBook) => {
    return xlsx.utils.sheet_to_json<{ [key: string]: unknown }>(Sheets[sheetName]!, { defval: '', raw: true });
  };
  const rows = toRows(workbook);
  const rowsWithDates = toRows(workbookWithDates);
  return {
    headers: Object.keys(rows[0] ?? {}).map((header) => header.trim()),
    rows: rows.map((row, index) => {
      return Object.fromEntries(
        Object.entries(row).map(([key, value]) => {
          const isDate = rowsWithDates[index]?.[key] instanceof Date;
          return [key.trim(), isDate ? dateToString(value) : cellToString(value)];
        })
      );
    })
  };
}

/**
 * Read the first sheet of a spreadsheet, telling one that holds only headers from an empty one.
 * `readWorkbook` names the columns after the first data row, so it finds none in either.
 */
async function readWorkbookOrHeaderRow(file: File): Promise<SourceTable> {
  const table = await readWorkbook(file);
  if (table.headers.length > 0) {
    return table;
  }
  const { read, utils } = await import('xlsx');
  const workbook = read(await file.arrayBuffer(), { type: 'array' });
  const [headerRow = []] = utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]!]!, {
    header: 1,
    raw: false
  });
  return { headers: headerRow.map(cellToString).filter(Boolean), rows: [] };
}

/** Parse a spreadsheet as a batch of subjects, which requires a usable set of columns. */
async function parseWorkbook(file: File): Promise<BulkParseResult> {
  const { headers, rows } = await readWorkbookOrHeaderRow(file);
  return buildResult(headers, rows);
}

function assertFileSize(file: File): void {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const limit = Math.round(MAX_FILE_SIZE_BYTES / 1_000_000);
    throw new BulkParseFailure([
      {
        message: {
          en: `File is larger than the ${limit} MB limit.`,
          es: `El archivo supera el límite de ${limit} MB.`,
          fr: `Le fichier dépasse la limite de ${limit} Mo.`
        }
      }
    ]);
  }
}

/** Only these extensions are offered; anything else is rejected before it is read. */
const ACCEPTED_FILE_EXTENSIONS = ['.csv', '.tsv', '.xlsx'] as const;

function isWorkbookFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.xlsx');
}

/**
 * A row that resolved to an identifier, with the row of the user's file it came from, so a caller
 * can report or drop it without holding the personal information beside it.
 */
type ResolvedRow = {
  id: string;
  /** 1-based, as the user's file numbers it: the header is row 1. */
  rowNumber: number;
};

/**
 * What the mapped columns resolved to. The rows the group cannot place are reported rather than
 * thrown, so the caller can offer to skip them; everything a file cannot recover from - a missing
 * field, an unreadable date, a duplicate - is still a refusal.
 */
type SubjectIdResolution = {
  /** Rows whose identifier is a prefix of more than one subject in the group. */
  ambiguousRows: number[];
  /** The rows that named a subject this group has, in file order. */
  matched: ResolvedRow[];
  /** Rows naming a subject this group does not have. */
  unknownRows: number[];
};

/**
 * Reduce parsed rows to the subject ids the API will be given.
 *
 * In PII mode the id is derived here with `generateSubjectHash`, the same function the rest of the
 * platform uses - the algorithm is never reimplemented, because its output is the subject's primary
 * key. The personal information itself stops at this function: a row is reported by its number and
 * never by anything the user wrote in it.
 */
async function resolveSubjectIds(
  result: BulkParseResult,
  { groupName, knownSubjectIds, maxSubjects }: { groupName: string; knownSubjectIds?: string[]; maxSubjects: number }
): Promise<SubjectIdResolution> {
  const errors: BulkParseError[] = [];
  const resolved: ResolvedRow[] = [];
  const ambiguousRows: number[] = [];
  const unknownRows: number[] = [];

  for (const [index, row] of result.rows.entries()) {
    // The header occupies row 1, so the first data row is row 2 in the user's file.
    const rowNumber = index + 2;
    if (result.mode === 'ID') {
      const value = row[columnFor(result.mapping, 'subjectId')]?.trim();
      if (!value) {
        errors.push({
          message: {
            en: 'Missing subject ID',
            es: 'Falta el identificador del sujeto',
            fr: "Il manque l'identifiant du sujet"
          },
          row: rowNumber
        });
        continue;
      }
      if (!knownSubjectIds) {
        resolved.push({ id: toStoredSubjectId(value, { groupName }), rowNumber });
        continue;
      }
      const match = matchKnownSubjectId(value, { groupName, knownSubjectIds });
      if (match.kind === 'MATCH') {
        resolved.push({ id: match.id, rowNumber });
      } else if (match.kind === 'AMBIGUOUS') {
        ambiguousRows.push(rowNumber);
      } else {
        unknownRows.push(rowNumber);
      }
      continue;
    }

    const firstName = row[columnFor(result.mapping, 'firstName')]?.trim();
    const lastName = row[columnFor(result.mapping, 'lastName')]?.trim();
    const rawDateOfBirth = row[columnFor(result.mapping, 'dateOfBirth')]?.trim();
    const rawSex = row[columnFor(result.mapping, 'sex')]?.trim();

    if (!firstName || !lastName || !rawDateOfBirth || !rawSex) {
      errors.push({
        message: {
          en: 'Missing first name, last name, date of birth or sex',
          es: 'Falta el nombre, el apellido, la fecha de nacimiento o el sexo',
          fr: 'Il manque le prénom, le nom, la date de naissance ou le sexe'
        },
        row: rowNumber
      });
      continue;
    }
    // Anything other than an unambiguous ISO date is refused rather than guessed: 03/04/2001 is a
    // different person in Montreal than in Boston, and a wrong guess silently hashes to a subject
    // who is not the one in the file.
    if (!ISO_DATE.test(rawDateOfBirth)) {
      errors.push({
        message: {
          en: 'Date of birth must be written as YYYY-MM-DD',
          es: 'La fecha de nacimiento debe escribirse como AAAA-MM-DD',
          fr: 'La date de naissance doit être écrite sous la forme AAAA-MM-JJ'
        },
        row: rowNumber
      });
      continue;
    }
    const dateOfBirth = new Date(`${rawDateOfBirth}T00:00:00.000Z`);
    if (Number.isNaN(dateOfBirth.getTime()) || dateOfBirth.toISOString().slice(0, 10) !== rawDateOfBirth) {
      errors.push({
        message: {
          en: 'Date of birth is not a real date',
          es: 'La fecha de nacimiento no existe en el calendario',
          fr: "La date de naissance n'existe pas dans le calendrier"
        },
        row: rowNumber
      });
      continue;
    }
    const sex = SEX_ALIASES[normalizeHeader(rawSex)];
    if (!sex || !$Sex.safeParse(sex).success) {
      errors.push({
        message: {
          en: 'Sex must be male or female',
          // `SEX_ALIASES` holds English and French words, so Spanish names the letters that work.
          es: 'El sexo debe indicarse como M (masculino) o F (femenino)',
          fr: 'Le sexe doit être masculin ou féminin'
        },
        row: rowNumber
      });
      continue;
    }
    const id = await generateSubjectHash({ dateOfBirth, firstName, lastName, sex });
    if (knownSubjectIds && !knownSubjectIds.includes(id)) {
      unknownRows.push(rowNumber);
    } else {
      resolved.push({ id, rowNumber });
    }
  }

  if (errors.length > 0) {
    throw new BulkParseFailure(errors);
  }

  // Reported by resolved id rather than by row, because two different rows of personal information
  // that hash to the same subject are a duplicate too.
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { id } of resolved) {
    if (seen.has(id)) {
      duplicates.add(id);
    }
    seen.add(id);
  }
  if (duplicates.size > 0) {
    throw new BulkParseFailure([
      {
        message: {
          en: `The same subject appears more than once (${duplicates.size} duplicated)`,
          es: `El mismo sujeto aparece más de una vez (duplicados: ${duplicates.size})`,
          fr: `Le même sujet figure plus d'une fois (${duplicates.size} en double)`
        }
      }
    ]);
  }
  if (resolved.length > maxSubjects) {
    throw new BulkParseFailure([
      {
        message: {
          en: `A single operation is limited to ${maxSubjects} subjects`,
          es: `Cada operación está limitada a ${maxSubjects} sujetos`,
          fr: `Chaque opération est limitée à ${maxSubjects} sujets`
        }
      }
    ]);
  }
  return { ambiguousRows, matched: resolved, unknownRows };
}

/**
 * The subjects a refusal says this group cannot assign to, across every issue naming some. Shared
 * so the count the review step offers to skip and the ids the submit then drops cannot disagree.
 */
function unavailableSubjectIds(failure: BulkAssignmentFailure | null): string[] {
  return (failure?.issues ?? []).flatMap((issue) => (issue.kind === 'SUBJECT_UNAVAILABLE' ? issue.subjectIds : []));
}

/** Hand a generated CSV to the browser as a download, and release the object URL behind it. */
function downloadCsv(csv: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const anchor = document.createElement('a');
  anchor.download = filename;
  anchor.href = url;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Serialize results for download. `escapeFormulae` is what stops a value beginning with `=`, `+`,
 * `-` or `@` from being executed as a formula when the file is opened in a spreadsheet.
 */
function toResultCsv(rows: { [key: string]: string }[]): string {
  return Papa.unparse(rows, { escapeFormulae: true });
}

/** A subject's email address, by the id the address belongs to. */
type SubjectEmails = { [subjectId: string]: string };

type EmailListResolution = {
  emails: SubjectEmails;
  /** Subjects the file names, and has a row for, but leaves without an address. */
  missingEmail: string[];
  /** Subject IDs the file names that match no subject in the group, as the file spells them. */
  unmatched: string[];
};

/**
 * Match each row of a parsed email list to a known subject and extract the email address. A row
 * that yields no address is counted rather than rejected, under the reason it yielded none - the
 * file may name a subject the group does not have, or name one and leave its address blank - so the
 * caller can tell the two apart. A row with no subject ID at all is attributable to nobody and is
 * passed over in silence.
 */
function resolveEmailList(
  rows: { [key: string]: string }[],
  mapping: Partial<{ [key: string]: CanonicalField }>,
  { groupName, knownSubjectIds }: { groupName: string; knownSubjectIds: string[] }
): EmailListResolution {
  const subjectIdHeader = Object.keys(mapping).find((header) => mapping[header] === 'subjectId');
  const emailHeader = Object.keys(mapping).find((header) => mapping[header] === 'email');
  if (!subjectIdHeader || !emailHeader) {
    return { emails: {}, missingEmail: [], unmatched: [] };
  }
  const emails: SubjectEmails = {};
  // Sets, so a subject listed on two rows is reported once: these name subjects, not rows.
  const missingEmail = new Set<string>();
  const unmatched = new Set<string>();
  for (const row of rows) {
    const rawId = row[subjectIdHeader]?.trim();
    if (!rawId) {
      continue;
    }
    const match = matchKnownSubjectId(rawId, { groupName, knownSubjectIds });
    // An ambiguous identifier names nobody in particular, which is as unusable here as one naming
    // nobody at all, and the file spelled both the same way.
    if (match.kind !== 'MATCH') {
      unmatched.add(rawId);
      continue;
    }
    const email = row[emailHeader]?.trim();
    if (!email) {
      missingEmail.add(match.id);
      continue;
    }
    emails[match.id] = email;
  }
  return {
    emails,
    // A subject given an address on one row and left blank on another has an address, so it is not
    // missing one, whichever order the rows came in.
    missingEmail: [...missingEmail].filter((subjectId) => !emails[subjectId]),
    unmatched: [...unmatched]
  };
}

type EmailListParseResult = {
  headers: string[];
  mapping: Partial<{ [key: string]: CanonicalField }>;
  rows: { [key: string]: string }[];
};

/**
 * Parse a source for the email-list upload. Unlike the subject batch, this does not require a
 * subject ID column or a complete PII set - any column layout is accepted and column detection is
 * best-effort, because the user maps the columns afterwards.
 */
function toEmailListResult({ headers, rows }: SourceTable): EmailListParseResult {
  if (headers.length === 0) {
    throw new BulkParseFailure([NO_COLUMNS_ERROR]);
  }
  const populated = rows.filter((row) => !isEmptyRow(row));
  if (populated.length === 0) {
    throw new BulkParseFailure([NO_DATA_ROWS_ERROR]);
  }
  const { mapping } = buildMapping(headers);
  return { headers, mapping, rows: populated };
}

function parseEmailListText(input: string): EmailListParseResult {
  return toEmailListResult(readDelimitedText(input));
}

async function parseEmailListWorkbook(file: File): Promise<EmailListParseResult> {
  return toEmailListResult(await readWorkbookOrHeaderRow(file));
}

export {
  ACCEPTED_FILE_EXTENSIONS,
  assertFileSize,
  buildResultRows,
  BulkParseFailure,
  detectMode,
  downloadCsv,
  FIELD_LABELS,
  isWorkbookFile,
  parseDelimitedText,
  parseEmailListText,
  parseEmailListWorkbook,
  parseWorkbook,
  resolveEmailList,
  resolveSubjectIds,
  resultCsvFilename,
  SUBJECT_ID_SPELLING_HINT,
  toResultCsv,
  toResultTsv,
  toWritableSubjectId,
  unavailableSubjectIds
};

export type {
  BulkParseError,
  BulkParseResult,
  BulkSourceMode,
  CanonicalField,
  EmailListParseResult,
  EmailListResolution,
  SubjectEmails,
  SubjectIdResolution
};
