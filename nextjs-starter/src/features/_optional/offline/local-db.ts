'use client';

import Dexie, { type Table } from 'dexie';

export interface PendingMutation {
  id?: number;
  resourceKey: string;
  syncedAt?: string;
  payload: Record<string, unknown>;
}

export interface CachedResource {
  resourceKey: string;
  cachedAt: string;
  data: Record<string, unknown>;
}

class LocalDatabase extends Dexie {
  pendingMutations!: Table<PendingMutation, number>;
  cachedResources!: Table<CachedResource, string>;

  constructor() {
    super('NextjsStarterLocalV2');
    this.version(1).stores({
      pendingMutations: '++id, resourceKey, syncedAt',
      cachedResources: 'resourceKey, cachedAt',
    });
  }
}

let db: LocalDatabase | null = null;

export function getLocalDb(): LocalDatabase {
  if (!db) {
    db = new LocalDatabase();
  }
  return db;
}
