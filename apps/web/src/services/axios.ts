/* eslint-disable @typescript-eslint/consistent-type-definitions -- AxiosRequestConfig is augmented by declaration merging into axios's interface, which a type alias cannot do */

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import axios, { isAxiosError } from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';

import { config } from '@/config';
import { useAppStore } from '@/store';

declare module 'axios' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- a merged declaration must repeat the type parameters of the interface it merges into
  export interface AxiosRequestConfig<D = any> {
    meta?: {
      disableDefaultAuth?: boolean;
      // Suppress the generic "HTTP Request Failed" toast so a caller can show its own specific error
      // message (e.g. a mutation onError) without the user seeing two notifications. A function
      // suppresses it only for the errors it returns true for.
      disableDefaultErrorNotification?: ((error: AxiosError) => boolean) | boolean;
      // Let a 401 reject like any other error instead of holding the request until the user has
      // signed in again. For the request that renews the token, which is how the app learns it cannot.
      disableDefaultReauthentication?: boolean;
      disableDefaultTimeout?: boolean;
    };
    // Internal: number of transient-failure retries already attempted for this request.
    retryCount?: number;
    // Internal: timestamp (ms) of the first transient failure, used to bound total retry patience.
    retryStartedAt?: number;
    // Internal: the access token this request was sent with, if any.
    sentAccessToken?: string;
  }
}

// The hospital network in front of the API intermittently drops connections (connection resets, DNS
// changes) and returns gateway errors (502/503/504) even when the backend is healthy. To avoid surfacing
// these transient blips to users, we retry idempotent requests with exponential backoff, waiting for the
// browser to come back online, until an overall time budget is exhausted.
const RETRY_BUDGET_MS = 15_000; // ~15s of patience before giving up and surfacing an error
const BASE_RETRY_DELAY_MS = 250;
const MAX_RETRY_DELAY_MS = 2000;
const MAX_OFFLINE_WAIT_MS = 15_000; // longest we block a single retry step waiting for the `online` event
const RETRYABLE_STATUS_CODES = new Set([502, 503, 504]);
const IDEMPOTENT_METHODS = new Set(['get', 'head', 'options']);

axios.defaults.baseURL = config.setup.apiBaseUrl;

/**
 * A transient error is one that is likely to succeed on a later attempt: a dropped/refused/reset
 * connection, a timeout (no response received), or an upstream gateway error. A "real" application error
 * (4xx, or a 5xx the server deliberately returned with a body) is not transient.
 */
function isTransientError(error: unknown): boolean {
  if (!isAxiosError(error)) {
    return false;
  }
  if (!error.response) {
    // No response at all: network failure (ERR_NETWORK), connection reset, or timeout (ECONNABORTED).
    return true;
  }
  return RETRYABLE_STATUS_CODES.has(error.response.status);
}

/** Only idempotent methods are safe to retry automatically — retrying a write risks duplicate submissions. */
function isRetryable(requestConfig: InternalAxiosRequestConfig, error: unknown): boolean {
  const method = requestConfig.method?.toLowerCase();
  if (!method || !IDEMPOTENT_METHODS.has(method)) {
    return false;
  }
  return isTransientError(error);
}

/** Exponential backoff with full jitter, capped, to avoid hammering an already-struggling network. */
function getRetryDelay(retryCount: number): number {
  const exponential = Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * 2 ** retryCount);
  return Math.random() * exponential;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Resolve once the browser reports it is back online, or after `timeout` ms, whichever comes first. */
function waitForOnline(timeout: number): Promise<void> {
  if (navigator.onLine) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const cleanup = () => {
      window.removeEventListener('online', handleOnline);
      clearTimeout(timer);
    };
    const handleOnline = () => {
      cleanup();
      resolve();
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, timeout);
    window.addEventListener('online', handleOnline);
  });
}

function waitForAccessTokenOtherThan(accessToken: string): Promise<void> {
  return new Promise((resolve) => {
    const unsubscribe = useAppStore.subscribe((state) => {
      if (state.accessToken !== accessToken) {
        unsubscribe();
        resolve();
      }
    });
  });
}

// Reflect the browser's connectivity in the store so the UI (banner, recovery screen) can react.
window.addEventListener('online', () => useAppStore.getState().setIsOnline(true));
window.addEventListener('offline', () => useAppStore.getState().setIsOnline(false));

axios.interceptors.request.use((config) => {
  const accessToken = useAppStore.getState().accessToken;

  config.headers.setAccept(['application/json', 'application/x-msgpack']);

  // Opted out by requests that can legitimately outlast it: setup, and instrument repository
  // imports and syncs, which can be CPU intensive, especially on a slow server
  if (!config.meta?.disableDefaultTimeout) {
    config.timeout = 10000; // abort request after 10 seconds
    config.timeoutErrorMessage = i18n.t({
      en: 'Network Error',
      es: 'Error de red',
      fr: 'Erreur de réseau'
    });
  }

  if (accessToken && !config.meta?.disableDefaultAuth) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
    config.sentAccessToken = accessToken;
  }

  return config;
});

axios.interceptors.response.use(
  (response) => {
    if (!import.meta.env.DEV) {
      return response;
    }
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(response);
      }, config.dev.networkLatency);
    });
  },
  async (error) => {
    const requestConfig = isAxiosError(error) ? error.config : undefined;

    // The API answers 401 on an authenticated route only from its guard, before the handler runs, so
    // sending the request again once the user has a valid token cannot repeat a write. Holding it,
    // instead of rejecting, is what keeps an instrument the user is filling in on the screen.
    if (
      requestConfig?.sentAccessToken &&
      isAxiosError(error) &&
      error.response?.status === 401 &&
      !requestConfig.meta?.disableDefaultReauthentication
    ) {
      const { sentAccessToken } = requestConfig;
      // Otherwise the token was renewed while this request was in flight, and only needs resending.
      if (useAppStore.getState().accessToken === sentAccessToken) {
        // The password dialog cannot be seen while an instrument fills the screen.
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(console.error);
        }
        useAppStore.getState().requireReauthentication();
        await waitForAccessTokenOtherThan(sentAccessToken);
      }
      // What follows is a new attempt, minutes later when it was held. Left in place, the time of an
      // earlier transient failure would leave it no patience for another.
      requestConfig.retryCount = undefined;
      requestConfig.retryStartedAt = undefined;
      return axios(requestConfig);
    }

    // Retry transient failures on idempotent requests before showing anything to the user. We keep
    // retrying (waiting out offline periods) until the overall time budget is exhausted.
    if (requestConfig && isRetryable(requestConfig, error)) {
      requestConfig.retryStartedAt ??= Date.now();
      const remainingBudget = RETRY_BUDGET_MS - (Date.now() - requestConfig.retryStartedAt);
      if (remainingBudget > 0) {
        const retryCount = requestConfig.retryCount ?? 0;
        requestConfig.retryCount = retryCount + 1;
        const store = useAppStore.getState();
        store.beginRetry();
        try {
          await waitForOnline(Math.min(remainingBudget, MAX_OFFLINE_WAIT_MS));
          await sleep(
            Math.min(
              getRetryDelay(retryCount),
              Math.max(0, RETRY_BUDGET_MS - (Date.now() - requestConfig.retryStartedAt))
            )
          );
          return await axios(requestConfig);
        } finally {
          store.endRetry();
        }
      }
    }

    const isNotificationDisabled = requestConfig?.meta?.disableDefaultErrorNotification;
    if (
      isAxiosError(error) &&
      (typeof isNotificationDisabled === 'function' ? isNotificationDisabled(error) : isNotificationDisabled)
    ) {
      return Promise.reject(error);
    }
    const notifications = useNotificationsStore.getState();
    if (!isAxiosError(error)) {
      notifications.addNotification({
        message: i18n.t({
          en: 'An unknown error occurred.',
          es: 'Ocurrió un error desconocido.',
          fr: "Une erreur inconnue s'est produite."
        }),
        type: 'error'
      });
      console.error(error);
      return Promise.reject(error as Error);
    }
    // For transient failures we could not recover from (retries exhausted, or a write we won't auto-retry),
    // show a calm connection message rather than a raw gateway status code, which only confuses users.
    if (isTransientError(error)) {
      notifications.addNotification({
        message: i18n.t({
          en: 'Unable to reach the server. Check your connection and try again.',
          es: 'No se pudo contactar con el servidor. Compruebe su conexión e inténtelo de nuevo.',
          fr: 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.'
        }),
        title: i18n.t({
          en: 'Connection Problem',
          es: 'Problema de conexión',
          fr: 'Problème de connexion'
        }),
        type: 'warning'
      });
      return Promise.reject(error);
    }
    notifications.addNotification({
      message: i18n.t({
        en: 'The request could not be completed.',
        es: 'No se pudo completar la solicitud.',
        fr: "La requête n'a pas pu être traitée."
      }),
      title: error.response?.status.toString(),
      type: 'error'
    });
    return Promise.reject(error);
  }
);

export { isTransientError };
