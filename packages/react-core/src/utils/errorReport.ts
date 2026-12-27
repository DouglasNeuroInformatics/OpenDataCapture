import { isAxiosError } from 'axios';

type ErrorReport = {
  cause?: ErrorReport;
  code?: string;
  message: string;
  name?: string;
  request?: {
    method?: string;
    path?: string;
  };
  stack?: string;
  status?: number;
};

const getPathWithoutCredentials = (url: string): string => {
  const { pathname } = new URL(url, 'http://localhost');
  // The gateway asks for nothing but the ID of an assignment, so whoever has it can answer as the
  // participant. `bulk` is the one literal segment the API serves in its place.
  return pathname.replace(/\/assignments\/(?!bulk(?:\/|$))[^/]+/, '/assignments/:id');
};

const describeError = (error: unknown, ancestors: readonly unknown[]): ErrorReport => {
  if (!(error instanceof Error)) {
    return { message: typeof error === 'string' ? error : Object.prototype.toString.call(error) };
  }
  const chain = [...ancestors, error];
  const report: ErrorReport = {
    cause: error.cause === undefined || chain.includes(error.cause) ? undefined : describeError(error.cause, chain),
    message: error.message,
    name: error.name,
    stack: error.stack
  };
  if (!isAxiosError(error)) {
    return report;
  }
  return {
    ...report,
    code: error.code,
    request: {
      method: error.config?.method,
      path: error.config?.url && getPathWithoutCredentials(error.config.url)
    },
    status: error.status
  };
};

/**
 * What a user may send to someone else about an error. It names each field it takes, because an
 * `AxiosError` carries the whole request, with the access token and the body, and a field a library
 * or an interceptor adds later must stay out too. The path is kept because it is how an administrator
 * finds the request in the API's log. It can name a subject, but holds nothing that grants access.
 */
const toErrorReport = (error: unknown): ErrorReport => describeError(error, []);

export { toErrorReport };
