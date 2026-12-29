import { z } from 'zod/v4';

import { $ActiveLanguages } from '../core/core.js';
import { $ReleaseInfo } from '../setup/setup.js';

const $GatewayHealthcheckFailureResult = z.object({
  ok: z.literal(false),
  status: z.number(),
  statusText: z.string()
});

/**
 * The instance-level state the gateway needs in order to render an assignment, pushed by `apps/api`
 * on every synchronization pass. Deliberately a projection of `SetupState` rather than the whole
 * shape: the rest of it either describes the API's own process (`release`, `uptime`) or gates UI the
 * gateway does not have, and the gateway is reachable from outside the instance's network, so it
 * should hold only what it renders.
 */
export type RemoteSetupState = z.infer<typeof $RemoteSetupState>;
export const $RemoteSetupState = z.object({
  activeLanguages: $ActiveLanguages
});

/**
 * Why the gateway refused a request from the assignment page, for the refusals the page explains to
 * the patient. Sent in the response body, beside `message` and `statusCode`.
 */
export type AssignmentRefusal = z.infer<typeof $AssignmentRefusal>;
export const $AssignmentRefusal = z.discriminatedUnion('code', [
  z.object({ code: z.literal('ASSIGNMENT_COMPLETED') }),
  z.object({ code: z.literal('ASSIGNMENT_EXPIRED') }),
  z.object({ code: z.literal('ASSIGNMENT_NOT_FOUND') }),
  z.object({ code: z.literal('SERIES_ITEM_MISMATCH'), nextItemIndex: z.number().int().nonnegative() })
]);

/** Given to the assignment page once the patient is verified, to authorize their submissions. */
export type AssignmentVerificationResult = {
  token: string;
};

export type GatewayHealthcheckSuccessResult = z.infer<typeof $GatewayHealthcheckSuccessResult>;
export const $GatewayHealthcheckSuccessResult = z.object({
  ok: z.literal(true),
  release: $ReleaseInfo,
  status: z.literal(200),
  uptime: z.number()
});

export type GatewayHealthcheckFailureResult = z.infer<typeof $GatewayHealthcheckFailureResult>;

export type GatewayHealthcheckResult = z.infer<typeof $GatewayHealthcheckResult>;
export const $GatewayHealthcheckResult = z.discriminatedUnion('ok', [
  $GatewayHealthcheckSuccessResult,
  $GatewayHealthcheckFailureResult
]);
