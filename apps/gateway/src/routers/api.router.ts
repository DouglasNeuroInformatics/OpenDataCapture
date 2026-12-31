import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import {
  $CreateRemoteAssignmentData,
  $CreateRemoteAssignmentsData,
  $UpdateRemoteAssignmentData
} from '@opendatacapture/schemas/assignment';
import type {
  AssignmentStatus,
  MutateAssignmentResponseBody,
  RemoteAssignment,
  UpdateRemoteAssignmentData
} from '@opendatacapture/schemas/assignment';
import { $RemoteSetupState } from '@opendatacapture/schemas/gateway';
import type { GatewayHealthcheckSuccessResult } from '@opendatacapture/schemas/gateway';
import { Router } from 'express';

import { isClosedToSubmissions, resolveAssignmentStatus } from '@/lib/assignment-expiry';
import { parseAssignmentTarget } from '@/lib/assignment-target';
import { findOutstandingAssignment } from '@/lib/outstanding-assignment';
import { prisma } from '@/lib/prisma';
import { countSubmittedSeriesItems } from '@/lib/series-progress';
import { updateSetupState } from '@/lib/setup-state';
import { logger } from '@/logger';
import { assignmentTokenMiddleware } from '@/middleware/assignment-token.middleware';
import { createJsonBodyMiddleware } from '@/middleware/json-body.middleware';
import { ah } from '@/utils/async-handler';
import { HttpException } from '@/utils/http-exception';

const router = Router();

/** What a patient may reach with the token of their assignment, and so mounted ahead of the API key check. */
const submissionRouter = Router();

/**
 * Sized for a batch of instrument bundles. Given to each route that reads a body, after the check of its
 * credential: on a router or the app it would inflate and parse the body of a request that is then
 * refused, and of one to the health check, which carries no key.
 */
const parseJsonBody = createJsonBodyMiddleware({ limit: '50mb' });

/**
 * Stores a submission as though the submissions of an assignment arrived one at a time. When another
 * is stored between the read and the write, this one writes nothing and is judged again.
 */
async function storeSubmission(id: string, submission: UpdateRemoteAssignmentData): Promise<void> {
  const assignment = await findOutstandingAssignment(id, isClosedToSubmissions);

  const target = parseAssignmentTarget(assignment);
  if (submission.kind === 'SERIES' && target.kind === 'SERIES') {
    const nextItemIndex = countSubmittedSeriesItems(assignment.encryptedData);
    if (submission.itemIndex !== nextItemIndex) {
      throw new HttpException(409, `Expected series item ${nextItemIndex}, not ${submission.itemIndex}`, {
        code: 'SERIES_ITEM_MISMATCH',
        nextItemIndex
      });
    }
    const remainingItemCount = target.items.length - submission.itemIndex - 1;
    // A series may end before its last item, as when consent is declined, but never after it.
    if (remainingItemCount < 0 || (remainingItemCount === 0 && submission.status !== 'COMPLETE')) {
      throw new HttpException(400, `Series of ${target.items.length} items must end with its last`);
    }
  } else if (submission.kind === 'SERIES' || target.kind === 'SERIES') {
    throw new HttpException(400, `Cannot store ${submission.kind} submission for instrument of kind ${target.kind}`);
  }

  const encryptResult = await HybridCrypto.encrypt({
    plainText: JSON.stringify(submission.data),
    publicKey: await assignment.getPublicKey()
  });

  let encryptedData: string, symmetricKey: string;
  if (submission.kind === 'SCALAR') {
    encryptedData = Buffer.from(encryptResult.cipherText).toString('base64');
    symmetricKey = Buffer.from(encryptResult.symmetricKey).toString('base64');
  } else {
    encryptedData = (assignment.encryptedData ?? '').concat(
      '$',
      Buffer.from(encryptResult.cipherText).toString('base64')
    );
    symmetricKey = (assignment.symmetricKey ?? '').concat(
      '$',
      Buffer.from(encryptResult.symmetricKey).toString('base64')
    );
  }

  const submittedAt = new Date();
  const { count } = await prisma.remoteAssignmentModel.updateMany({
    data: {
      completedAt: submission.status === 'COMPLETE' ? submittedAt : undefined,
      encryptedData,
      lastSubmittedAt: submittedAt,
      status: submission.status,
      symmetricKey
    },
    // Every submission changes `encryptedData`, so an unchanged one means none was stored since the read.
    where: { encryptedData: assignment.encryptedData, id }
  });
  if (count === 0) {
    await storeSubmission(id, submission);
  }
}

router.get(
  '/assignments',
  ah(async (req, res) => {
    // An API of version 2.7.2 or earlier deletes whatever is reported as expired, without importing the
    // items submitted of a series. So only one that says it imports them is told of those that have some.
    const importsExpiredSeries = req.query.importsExpiredSeries === 'true';
    const assignments = await prisma.remoteAssignmentModel.findMany();
    return res.status(200).json(
      assignments.map((assignment) => {
        return {
          ...assignment,
          status:
            assignment.encryptedData && !importsExpiredSeries
              ? (assignment.status as AssignmentStatus)
              : resolveAssignmentStatus({ ...assignment, status: assignment.status as AssignmentStatus })
        };
      }) satisfies RemoteAssignment[]
    );
  })
);

router.post(
  '/assignments',
  parseJsonBody,
  ah(async (req, res) => {
    const result = await $CreateRemoteAssignmentData.safeParseAsync(req.body);
    if (!result.success) {
      logger.error(result.error.issues);
      throw new HttpException(400, 'Bad Request');
    }
    const { instrumentContainer, publicKey, ...assignment } = result.data;

    await prisma.remoteAssignmentModel.create({
      data: {
        ...assignment,
        rawPublicKey: Buffer.from(publicKey),
        targetStringified: JSON.stringify(instrumentContainer)
      }
    });
    res.status(201).send({ success: true } satisfies MutateAssignmentResponseBody);
  })
);

// Declared before `/assignments/:id` so `bulk` is not captured as an id by the routes below.
router.post(
  '/assignments/bulk',
  parseJsonBody,
  ah(async (req, res) => {
    const result = await $CreateRemoteAssignmentsData.safeParseAsync(req.body);
    if (!result.success) {
      logger.error(result.error.issues);
      throw new HttpException(400, 'Bad Request');
    }
    const { assignments, instruments } = result.data;

    const containerByInstrumentId = new Map(
      instruments.map(({ instrumentContainer, instrumentId }) => [instrumentId, instrumentContainer])
    );
    // Resolve every bundle before writing anything: a batch referencing an instrument the caller
    // did not send is a malformed request, not a partially valid one.
    const records = assignments.map(({ instrumentId, publicKey, ...assignment }) => {
      const instrumentContainer = containerByInstrumentId.get(instrumentId);
      if (!instrumentContainer) {
        throw new HttpException(400, `Missing instrument container for assignment: ${assignment.id}`);
      }
      return {
        ...assignment,
        rawPublicKey: Buffer.from(publicKey),
        targetStringified: JSON.stringify(instrumentContainer)
      };
    });

    // All-or-nothing: the core API deletes its own staged rows when this call fails, so a batch
    // that half-succeeded here would leave assignment links live with no record on the other side.
    await prisma.$transaction(records.map((data) => prisma.remoteAssignmentModel.create({ data })));

    res.status(201).send({ success: true } satisfies MutateAssignmentResponseBody);
  })
);

submissionRouter.patch(
  '/assignments/:id',
  assignmentTokenMiddleware,
  parseJsonBody,
  ah(async (req, res) => {
    const id = req.params.id as string;
    const result = await $UpdateRemoteAssignmentData.safeParseAsync(req.body);
    if (!result.success) {
      logger.error(result.error.issues);
      throw new HttpException(400, 'Bad Request');
    }
    await storeSubmission(id, result.data);
    res.status(200).json({ success: true } satisfies MutateAssignmentResponseBody);
  })
);

router.delete(
  '/assignments/:id',
  ah(async (req, res) => {
    const id = req.params.id as string;
    const assignment = await prisma.remoteAssignmentModel.findFirst({
      where: { id }
    });
    if (!assignment) {
      throw new HttpException(404, `Failed to Find Assignment with ID: ${id}`);
    }
    await prisma.remoteAssignmentModel.delete({
      where: { id }
    });
    res.status(200).json({ success: true } satisfies MutateAssignmentResponseBody);
  })
);

// A full replacement rather than a patch, so a retry, a duplicate and the periodic reconcile in
// `apps/api` are all the same request.
router.put(
  '/setup-state',
  parseJsonBody,
  ah(async (req, res) => {
    const result = await $RemoteSetupState.safeParseAsync(req.body);
    if (!result.success) {
      logger.error(result.error.issues);
      throw new HttpException(400, 'Bad Request');
    }
    updateSetupState(result.data);
    res.status(204).end();
  })
);

router.get('/healthcheck', (_, res) => {
  res.status(200).json({
    ok: true,
    release: __RELEASE__,
    status: 200,
    uptime: Math.round(process.uptime())
  } satisfies GatewayHealthcheckSuccessResult);
});

export { router as apiRouter, submissionRouter };
