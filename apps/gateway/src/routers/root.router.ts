import { $InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import { Router } from 'express';
import type { ErrorRequestHandler, Request, Response } from 'express';

import { AssignmentUnavailableException, findOutstandingAssignment } from '@/lib/outstanding-assignment';
import { countSubmittedSeriesItems } from '@/lib/series-progress';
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
    const assignment = await findOutstandingAssignment(id);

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

    sendPage(res, 200, {
      ...getBaseRootProps(req),
      id,
      initialSeriesIndex: countSubmittedSeriesItems(assignment.encryptedData),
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

const unavailablePageMiddleware: ErrorRequestHandler = (err, req, res, next) => {
  if (!(err instanceof AssignmentUnavailableException)) {
    next(err);
    return;
  }
  sendPage(res, err.status, { ...getBaseRootProps(req), kind: 'unavailable', reason: err.reason });
};

router.use(unavailablePageMiddleware);

export { router as rootRouter };
