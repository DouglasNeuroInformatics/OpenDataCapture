import { $StartSessionRefusal } from '@opendatacapture/schemas/session';
import { isAxiosError } from 'axios';

/** Whether a session was refused because its subject's id came from an earlier definition of the custom fields. */
export function isCustomFieldsChangedError(error: unknown): boolean {
  return isAxiosError(error) && $StartSessionRefusal.safeParse(error.response?.data).success;
}
