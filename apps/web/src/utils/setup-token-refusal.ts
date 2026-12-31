import { $SetupTokenRefusal } from '@opendatacapture/schemas/setup';
import type { SetupTokenRefusal } from '@opendatacapture/schemas/setup';
import { isAxiosError } from 'axios';

/** Why setup refused the token it was sent, or null for any other error. */
export function getSetupTokenRefusalCode(error: unknown): null | SetupTokenRefusal['code'] {
  if (!isAxiosError(error)) {
    return null;
  }
  return $SetupTokenRefusal.safeParse(error.response?.data).data?.code ?? null;
}
