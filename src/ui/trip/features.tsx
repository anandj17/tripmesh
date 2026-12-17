import type React from 'react';
import type { SyncEngine } from '../../core';
import type { FileStore } from '../../rn/fileStore';
import type { IconName } from '../components';
import type { Nav } from '../nav';
import { ExpensesComingSoon } from './ExpensesComingSoon';
import { PhotosTab } from './PhotosTab';
import { GamesTab } from '../games/GamesTab';

export interface TabProps {
  engine: SyncEngine;
  store: FileStore;
  tripId: string;
  nav: Nav;
}

export interface TripFeature {
  key: string;
  title: string;
  icon: IconName;
  /** Small tag next to the title, e.g. "SOON". */
  badge?: string;
  Component: React.ComponentType<TabProps>;
}

/**
 * The tabs of a trip. To add a feature (itinerary, notes, packing list…):
 *  1. add a record kind and its validation in src/core (types.ts, merge.ts),
 *  2. write a tab component here and register it below.
 * Phones on older versions keep and relay the new records without showing them.
 */
/** Expenses are shown as "coming soon" for now; flip to true together with the tab above. */
export const EXPENSES_LIVE = false;

export const TRIP_FEATURES: TripFeature[] = [
  { key: 'photos', title: 'Photos', icon: 'images-outline', Component: PhotosTab },
  // Coming soon: swap ExpensesComingSoon for ExpensesTab (and drop the badge) to launch.
  { key: 'expenses', title: 'Expenses', icon: 'wallet-outline', badge: 'SOON', Component: ExpensesComingSoon },
  { key: 'games', title: 'Games', icon: 'game-controller-outline', Component: GamesTab },
];
