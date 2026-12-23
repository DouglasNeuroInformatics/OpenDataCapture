import { useRef } from 'react';

import type { Promisable } from 'type-fest';

/**
 * Holds the save of the one submission accepted for each item, so that a repeat submission is given
 * that save instead of storing the answers again. An interactive task stays live until the save
 * resolves, and a second `done()` submits it again in that time. A form can be submitted again only
 * in the moment before its submit button is disabled.
 *
 * A failed save is forgotten, so the item can be submitted again. A successful one is not: an item
 * can still submit between its save resolving and React rendering what follows it.
 */
export function useAcceptedSave(itemKey: number | string): {
  acceptSave: (save: Promisable<void>) => Promise<void>;
  getAcceptedSave: () => Promise<void> | undefined;
} {
  const savesRef = useRef(new Map<number | string, Promise<void>>());
  return {
    acceptSave: (promisableSave) => {
      const save = Promise.resolve(promisableSave);
      savesRef.current.set(itemKey, save);
      save.catch(() => {
        savesRef.current.delete(itemKey);
      });
      return save;
    },
    getAcceptedSave: () => savesRef.current.get(itemKey)
  };
}
