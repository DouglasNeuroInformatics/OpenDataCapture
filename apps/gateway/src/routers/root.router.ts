import { Router } from 'express';
import type { ErrorRequestHandler, Request, Response } from 'express';

import { isClosedToVisitors } from '@/lib/assignment-expiry';
import { parseAssignmentTarget } from '@/lib/assignment-target';
import { AssignmentUnavailableException, findOutstandingAssignment } from '@/lib/outstanding-assignment';
import { countSubmittedSeriesItems } from '@/lib/series-progress';
import { getActiveLanguages, resolveLanguage } from '@/lib/setup-state';
import type { RootProps } from '@/Root';
import { ah } from '@/utils/async-handler';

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
    const assignment = await findOutstandingAssignment(id, isClosedToVisitors);

    sendPage(res, 200, {
      ...getBaseRootProps(req),
      id,
      initialSeriesIndex: countSubmittedSeriesItems(assignment.encryptedData),
      kind: 'assignment',
      redirectUrl: assignment.redirectUrl ?? undefined,
      target: parseAssignmentTarget(assignment)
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
