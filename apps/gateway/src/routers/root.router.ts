import { $InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import { Router } from 'express';
import type { Request, Response } from 'express';

import { prisma } from '@/lib/prisma';
import { getActiveLanguages, resolveLanguage } from '@/lib/setup-state';
import { logger } from '@/logger';
import type { RootProps } from '@/Root';
import { ah } from '@/utils/async-handler';
import { generateToken } from '@/utils/auth';

const router = Router();

const getBaseRootProps = (req: Request) => ({
  activeLanguages: getActiveLanguages(),
  language: resolveLanguage(req.query.lang, req.headers['accept-language'])
});

const sendPage = (res: Response, status: number, props: RootProps) => {
  const html = res.locals.loadRoot(props);
  res.status(status).set({ 'Content-Type': 'text/html', Vary: 'Accept-Language' }).end(html);
};

router.get(
  '/assignments/:id',
  ah(async (req, res) => {
    const id = req.params.id! as string;
    const assignment = await prisma.remoteAssignmentModel.findFirst({
      where: { id }
    });
    if (!assignment) {
      sendPage(res, 404, { ...getBaseRootProps(req), kind: 'unavailable', reason: 'not-found' });
      return;
    } else if (assignment.completedAt) {
      sendPage(res, 409, { ...getBaseRootProps(req), kind: 'unavailable', reason: 'completed' });
      return;
    }

    const targetParseResult = await $InstrumentBundleContainer.safeParseAsync(JSON.parse(assignment.targetStringified));
    if (!targetParseResult.success) {
      logger.error(targetParseResult.error.issues);
      res.status(500).set({ 'Content-Type': 'application/json' }).json({
        error: 'Internal Server Error',
        message: 'Failed to parse target instrument from database',
        statusCode: 500
      });
      return;
    }

    let initialSeriesIndex: number | undefined;
    if (assignment.encryptedData?.startsWith('$')) {
      initialSeriesIndex = assignment.encryptedData.slice(1).split('$').length;
    }

    sendPage(res, 200, {
      ...getBaseRootProps(req),
      id,
      initialSeriesIndex,
      kind: 'assignment',
      redirectUrl: assignment.redirectUrl ?? undefined,
      target: targetParseResult.data,
      token: generateToken(assignment.id)
    });
  })
);

router.get('/', (req, res) => {
  sendPage(res, 200, { ...getBaseRootProps(req), kind: 'landing' });
});

export { router as rootRouter };
