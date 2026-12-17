import { useEffect, useState } from 'react';
import type { SyncEngine } from '../core';

/** Re-renders (at most every 150 ms) when the engine reports a change for this album or a global one. */
export function useEngineVersion(engine: SyncEngine, albumId?: string): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = engine.subscribe((id) => {
      if (albumId && id && id !== albumId) return;
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        setVersion((v) => v + 1);
      }, 150);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [engine, albumId]);
  return version;
}
