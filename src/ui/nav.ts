import type { GameKind } from '../core';

/** Simple stack navigation. Add a route here when adding a screen. */
export type Route =
  | { name: 'trips' }
  | { name: 'trip'; tripId: string; tab?: string }
  | { name: 'tripInfo'; tripId: string }
  | { name: 'invite'; tripId: string }
  | { name: 'scan' }
  | { name: 'viewer'; tripId: string; photoId: string }
  | { name: 'expenseEdit'; tripId: string; expenseId?: string }
  | { name: 'expense'; tripId: string; expenseId: string }
  | { name: 'settle'; tripId: string }
  | { name: 'game'; tripId: string; gameId: string }
  | { name: 'passGame'; tripId: string; kind: GameKind }
  | { name: 'tripStorage'; tripId: string }
  | { name: 'storage' }
  | { name: 'network' }
  | { name: 'settings' }
  | { name: 'diagnostics' }
  | { name: 'troubleshoot'; tripId?: string };

export interface Nav {
  push(r: Route): void;
  pop(): void;
  replace(r: Route): void;
  /** Pops back to the first route matching name, or to the root. */
  popTo(name: Route['name']): void;
}
