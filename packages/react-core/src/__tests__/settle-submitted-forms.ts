/**
 * Waits out the 500 ms that libui's `Form` lets pass before it resets itself, even once unmounted. A test that
 * read the answers sooner would miss a reset, and a file that ended sooner would leave the reset to throw in an
 * environment already torn down.
 */
export function settleSubmittedForms(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 500);
  });
}
