import type React from 'react';
import type { SyncEngine } from '../../core';
import type { FileStore } from '../../rn/fileStore';
import type { IconName } from '../components';
import type { Nav } from '../nav';
import { ExpensesTab } from './ExpensesTab';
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
/** Expenses are live. To hide them again: set false and use ExpensesComingSoon as the tab below. */
export const EXPENSES_LIVE = true;

export const TRIP_FEATURES: TripFeature[] = [
  { key: 'photos', title: 'Photos', icon: 'images-outline', Component: PhotosTab },
  { key: 'expenses', title: 'Expenses', icon: 'wallet-outline', Component: ExpensesTab },
  { key: 'games', title: 'Games', icon: 'game-controller-outline', Component: GamesTab },
];
