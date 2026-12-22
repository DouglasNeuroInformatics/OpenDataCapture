type JsonReader = {
  boolean: () => boolean;
  field: (key: string) => JsonReader;
  list: () => JsonReader[];
  nullable: () => JsonReader | null;
  number: () => number;
  path: string;
  string: () => string;
};

function isRecord(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null;
}

function readJson(value: unknown, path: string): JsonReader {
  const fail = (expected: string) => new Error(`Expected ${path} to be ${expected}`);
  return {
    boolean: () => {
      if (typeof value !== 'boolean') {
        throw fail('a boolean');
      }
      return value;
    },
    field: (key) => {
      if (!isRecord(value)) {
        throw fail('an object');
      }
      return readJson(value[key], `${path}.${key}`);
    },
    list: () => {
      if (!Array.isArray(value)) {
        throw fail('an array');
      }
      return value.map((item, index) => readJson(item, `${path}[${index}]`));
    },
    nullable: () => (value === null ? null : readJson(value, path)),
    number: () => {
      if (typeof value !== 'number') {
        throw fail('a number');
      }
      return value;
    },
    path,
    string: () => {
      if (typeof value !== 'string') {
        throw fail('a string');
      }
      return value;
    }
  };
}

export { readJson };
export type { JsonReader };
