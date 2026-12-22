/* eslint-disable @typescript-eslint/consistent-type-definitions -- these augment React's JSX interfaces by declaration merging, which a type alias cannot do */

/** Every label the widget reads. It takes the browser's language for one it is not given. */
type CapLabel =
  | 'error-aria-label'
  | 'error-label'
  | 'group-aria-label'
  | 'initial-state'
  | 'required-label'
  | 'solved-label'
  | 'troubleshooting-label'
  | 'verified-aria-label'
  | 'verify-aria-label'
  | 'verifying-aria-label'
  | 'verifying-label'
  | 'wasm-disabled';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'cap-widget': {
        [key: string]: any;
        'data-cap-api-endpoint': string;
      } & { [K in CapLabel as `data-cap-i18n-${K}`]: string };
    }
  }
}

declare global {
  interface GlobalEventHandlersEventMap {
    solve: CustomEvent<{ token: string }>;
  }
}

export {};
