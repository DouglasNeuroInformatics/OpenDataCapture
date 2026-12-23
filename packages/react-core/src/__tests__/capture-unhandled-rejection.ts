/**
 * Resolves to the error that `action` leaves unhandled, on which Vitest would otherwise fail the run. libui's
 * `Form` awaits its `onSubmit` without a `catch`, so this is how a submission that was not saved surfaces.
 */
export async function captureUnhandledRejection(action: () => void): Promise<unknown> {
  const listeners = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  try {
    const rejection = new Promise<unknown>((resolve) => {
      process.once('unhandledRejection', resolve);
    });
    action();
    return await rejection;
  } finally {
    process.removeAllListeners('unhandledRejection');
    listeners.forEach((listener) => process.on('unhandledRejection', listener));
  }
}
