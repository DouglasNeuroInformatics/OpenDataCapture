import type { Solution } from '@cap.js/server';
import type { AssignmentVerificationResult } from '@opendatacapture/schemas/gateway';
import { Router } from 'express';
import { z } from 'zod/v4';

import { isClosedToSubmissions } from '@/lib/assignment-expiry';
import { cap } from '@/lib/cap';
import { findOutstandingAssignment } from '@/lib/outstanding-assignment';
import { ah } from '@/utils/async-handler';
import { generateToken } from '@/utils/auth';
import { HttpException } from '@/utils/http-exception';

const $Solution = z.object({
  solutions: z.array(z.number()),
  token: z.string()
}) satisfies z.ZodType<Solution>;

const $VerifyRequest = z.object({
  id: z.string(),
  token: z.string()
});

const router = Router();

router.post(
  '/challenge',
  ah(async (_, res) => {
    res.status(200).json(
      await cap.createChallenge({
        challengeDifficulty: 4,
        expiresMs: 60_000 * 5
      })
    );
  })
);

router.post(
  '/redeem',
  ah(async (req, res) => {
    const result = await $Solution.safeParseAsync(req.body);
    if (!result.success) {
      throw new HttpException(400, 'Bad Request');
    }
    const { solutions, token } = result.data;
    res.status(200).json(await cap.redeemChallenge({ solutions, token }));
  })
);

// Exchanges a redeemed Cap token, once, for the token that authorizes submissions to the assignment.
// That one does not expire and nothing here remembers it, so a patient can submit until the assignment
// expires, however long the form took them, and after a restart.
router.post(
  '/verify',
  ah(async (req, res) => {
    const result = await $VerifyRequest.safeParseAsync(req.body);
    if (!result.success) {
      throw new HttpException(400, 'Bad Request');
    }
    const { id, token } = result.data;
    if (!(await cap.validateToken(token)).success) {
      throw new HttpException(403, 'Invalid proof-of-work token');
    }
    const assignment = await findOutstandingAssignment(id, isClosedToSubmissions);
    res.status(200).json({ token: generateToken(assignment.id) } satisfies AssignmentVerificationResult);
  })
);

export { router as capRouter };
