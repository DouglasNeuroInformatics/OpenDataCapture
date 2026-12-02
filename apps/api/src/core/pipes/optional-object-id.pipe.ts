import { ParseSchemaPipe } from '@douglasneuroinformatics/libnest';
import { Injectable } from '@nestjs/common';
import { $ObjectId } from '@opendatacapture/schemas/core';

/**
 * Validates a query parameter that names a document by its ObjectID and may be left out. Unlike
 * `ValidObjectIdPipe`, which refuses `undefined`, an omitted value passes through unchanged.
 */
@Injectable()
export class OptionalObjectIdPipe extends ParseSchemaPipe<string> {
  constructor() {
    super({ isOptional: true, schema: $ObjectId });
  }
}
