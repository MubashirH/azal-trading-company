import { Injectable, signal } from '@angular/core';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ClientOrder,
  ExpenseEntry,
  InventoryEntry,
  Party,
  PartyType,
  PaymentRecord,
  WastageEntry,
} from '../models/ledger.models';
import { getFirebaseDb } from './firebase.client';

export interface FirestoreLedgerSnapshot {
  idCounter: number;
  parties: Party[];
  inventoryEntries: InventoryEntry[];
  clientOrders: ClientOrder[];
  paymentRecords: PaymentRecord[];
  wastageEntries: WastageEntry[];
  expenseEntries: ExpenseEntry[];
}

export type CloudSyncStatus = 'idle' | 'loading' | 'syncing' | 'synced' | 'error';

const COLLECTION_NAMES = [
  'parties',
  'inventoryEntries',
  'clientOrders',
  'payments',
  'wastageEntries',
  'expenses',
] as const;

type CollectionName = (typeof COLLECTION_NAMES)[number];

/**
 * Strips undefined values recursively because Cloud Firestore rejects `undefined`.
 */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

@Injectable({
  providedIn: 'root',
})
export class FirestoreLedgerService {
  readonly syncStatus = signal<CloudSyncStatus>('idle');
  readonly syncError = signal<string | null>(null);

  /** Tracks last synced serialized JSON per doc so we only write actual diffs. */
  private syncedDocCache: Record<CollectionName, Map<string, string>> = {
    parties: new Map(),
    inventoryEntries: new Map(),
    clientOrders: new Map(),
    payments: new Map(),
    wastageEntries: new Map(),
    expenses: new Map(),
  };

  private writeChain: Promise<void> = Promise.resolve();

  async bootstrapAndLoad(ownerUid: string): Promise<FirestoreLedgerSnapshot> {
    this.syncStatus.set('loading');
    this.syncError.set(null);

    try {
      const db = getFirebaseDb();
      const ledgerRef = doc(db, 'ledger', ownerUid);
      const rootSnap = await getDoc(ledgerRef);

      if (!rootSnap.exists()) {
        await setDoc(ledgerRef, {
          name: 'Mudabbir Ledger',
          sourcePartyId: null,
          currency: 'INR',
          bagSizeKg: 25,
          idCounter: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const [partiesSnap, invSnap, ordSnap, paySnap, wstSnap, expSnap] = await Promise.all([
        getDocs(collection(db, 'ledger', ownerUid, 'parties')),
        getDocs(collection(db, 'ledger', ownerUid, 'inventoryEntries')),
        getDocs(collection(db, 'ledger', ownerUid, 'clientOrders')),
        getDocs(collection(db, 'ledger', ownerUid, 'payments')),
        getDocs(collection(db, 'ledger', ownerUid, 'wastageEntries')),
        getDocs(collection(db, 'ledger', ownerUid, 'expenses')),
      ]);

      const parties = partiesSnap.docs.map((d) => ({ ...(d.data() as Party), id: d.id }));
      const inventoryEntries = invSnap.docs.map((d) => ({
        ...(d.data() as InventoryEntry),
        id: d.id,
      }));
      const clientOrders = ordSnap.docs.map((d) => ({ ...(d.data() as ClientOrder), id: d.id }));
      const paymentRecords = paySnap.docs.map((d) => ({
        ...(d.data() as PaymentRecord),
        id: d.id,
      }));
      const wastageEntries = wstSnap.docs.map((d) => ({
        ...(d.data() as WastageEntry),
        id: d.id,
      }));
      const expenseEntries = expSnap.docs.map((d) => ({
        ...(d.data() as ExpenseEntry),
        id: d.id,
      }));

      const rootData = rootSnap.exists() ? rootSnap.data() : null;
      const savedCounter =
        typeof rootData?.['idCounter'] === 'number' && rootData['idCounter'] > 0
          ? rootData['idCounter']
          : 1;

      const snapshot: FirestoreLedgerSnapshot = {
        idCounter: savedCounter,
        parties,
        inventoryEntries,
        clientOrders,
        paymentRecords,
        wastageEntries,
        expenseEntries,
      };

      this.rebuildCache(snapshot);
      this.syncStatus.set('synced');
      return snapshot;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load data from Firestore.';
      this.syncError.set(msg);
      this.syncStatus.set('error');
      throw err;
    }
  }

  queueSync(ownerUid: string, snapshot: FirestoreLedgerSnapshot): Promise<void> {
    this.writeChain = this.writeChain
      .catch(() => {})
      .then(() => this.syncSnapshot(ownerUid, snapshot));
    return this.writeChain;
  }

  queueClearAll(ownerUid: string): Promise<void> {
    return this.queueSync(ownerUid, {
      idCounter: 1,
      parties: [],
      inventoryEntries: [],
      clientOrders: [],
      paymentRecords: [],
      wastageEntries: [],
      expenseEntries: [],
    });
  }

  resetCache(): void {
    for (const col of COLLECTION_NAMES) {
      this.syncedDocCache[col].clear();
    }
    this.syncStatus.set('idle');
    this.syncError.set(null);
  }

  private async syncSnapshot(ownerUid: string, snapshot: FirestoreLedgerSnapshot): Promise<void> {
    this.syncStatus.set('syncing');
    this.syncError.set(null);

    try {
      const db = getFirebaseDb();
      const operations: {
        type: 'set' | 'delete';
        col: CollectionName;
        id: string;
        data?: Record<string, unknown>;
      }[] = [];

      const collections: Record<CollectionName, { id: string }[]> = {
        parties: snapshot.parties,
        inventoryEntries: snapshot.inventoryEntries,
        clientOrders: snapshot.clientOrders,
        payments: snapshot.paymentRecords,
        wastageEntries: snapshot.wastageEntries,
        expenses: snapshot.expenseEntries,
      };

      for (const colName of COLLECTION_NAMES) {
        const items = collections[colName];
        const cache = this.syncedDocCache[colName];
        const currentIds = new Set<string>();

        for (const item of items) {
          currentIds.add(item.id);
          const clean = stripUndefined(item as unknown as Record<string, unknown>);
          const serialized = JSON.stringify(clean);
          if (cache.get(item.id) !== serialized) {
            operations.push({ type: 'set', col: colName, id: item.id, data: clean });
          }
        }

        for (const cachedId of cache.keys()) {
          if (!currentIds.has(cachedId)) {
            operations.push({ type: 'delete', col: colName, id: cachedId });
          }
        }
      }

      // Commit in chunks of 400 (Firestore limit is 500 writes per batch)
      const CHUNK_SIZE = 400;
      for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
        const chunk = operations.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const op of chunk) {
          const ref = doc(db, 'ledger', ownerUid, op.col, op.id);
          if (op.type === 'set' && op.data) {
            batch.set(ref, op.data);
          } else {
            batch.delete(ref);
          }
        }
        await batch.commit();
      }

      const sourceParty = snapshot.parties.find((p) => p.type === PartyType.SOURCE) ?? null;
      await setDoc(
        doc(db, 'ledger', ownerUid),
        {
          name: 'Mudabbir Ledger',
          sourcePartyId: sourceParty?.id ?? null,
          currency: 'INR',
          bagSizeKg: 25,
          idCounter: snapshot.idCounter,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      this.rebuildCache(snapshot);
      this.syncStatus.set('synced');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to sync changes to Firestore.';
      this.syncError.set(msg);
      this.syncStatus.set('error');
    }
  }

  private rebuildCache(snapshot: FirestoreLedgerSnapshot): void {
    const collections: Record<CollectionName, { id: string }[]> = {
      parties: snapshot.parties,
      inventoryEntries: snapshot.inventoryEntries,
      clientOrders: snapshot.clientOrders,
      payments: snapshot.paymentRecords,
      wastageEntries: snapshot.wastageEntries,
      expenses: snapshot.expenseEntries,
    };

    for (const colName of COLLECTION_NAMES) {
      const map = new Map<string, string>();
      for (const item of collections[colName]) {
        const clean = stripUndefined(item as unknown as Record<string, unknown>);
        map.set(item.id, JSON.stringify(clean));
      }
      this.syncedDocCache[colName] = map;
    }
  }
}
