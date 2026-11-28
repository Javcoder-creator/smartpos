/**
 * SMARTPOS Offline Storage & Synchronization Engine (IndexedDB)
 * Ensures seamless cashier operations even during total internet outages
 */

const DB_NAME = 'smartpos_offline_db';
const DB_VERSION = 1;
const STORE_PRODUCTS = 'products';
const STORE_PENDING_SALES = 'pending_sales';

export interface OfflineProduct {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  barcodes?: Array<{ barcode: string }>;
  categoryId?: string;
  sellingPrice: number;
  costPrice: number;
  unit: string;
}

export interface PendingSale {
  id: string; // client uuid for idempotency / tracking
  branchId: string;
  customerId?: string;
  shiftId?: string;
  items: Array<{ productId: string; quantity: number; unitPrice: number; discountAmount?: number }>;
  discountAmount?: number;
  payments: Array<{ method: string; amount: number }>;
  totalAmount: number;
  notes?: string;
  createdAt: string;
  isSynced: boolean;
}

class OfflineSyncEngine {
  private db: IDBDatabase | null = null;
  private syncing = false;

  async init(): Promise<IDBDatabase> {
    if (this.db) return this.db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event: any) => {
        const db = event.target.result as IDBDatabase;

        if (!db.objectStoreNames.contains(STORE_PRODUCTS)) {
          db.createObjectStore(STORE_PRODUCTS, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(STORE_PENDING_SALES)) {
          const salesStore = db.createObjectStore(STORE_PENDING_SALES, { keyPath: 'id' });
          salesStore.createIndex('isSynced', 'isSynced', { unique: false });
        }
      };

      request.onsuccess = (event: any) => {
        this.db = event.target.result;
        resolve(this.db!);
      };

      request.onerror = (err) => {
        console.error('IndexedDB open error:', err);
        reject(err);
      };
    });
  }

  /**
   * Cache products locally for offline search & scanning
   */
  async cacheProducts(products: OfflineProduct[]): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PRODUCTS, 'readwrite');
      const store = tx.objectStore(STORE_PRODUCTS);
      store.clear();

      products.forEach((prod) => store.put(prod));

      tx.oncomplete = () => resolve();
      tx.onerror = (err) => reject(err);
    });
  }

  /**
   * Retrieve all locally cached products
   */
  async getCachedProducts(): Promise<OfflineProduct[]> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PRODUCTS, 'readonly');
      const store = tx.objectStore(STORE_PRODUCTS);
      const req = store.getAll();

      req.onsuccess = () => resolve(req.result || []);
      req.onerror = (err) => reject(err);
    });
  }

  /**
   * Store sale created while offline
   */
  async savePendingSale(sale: PendingSale): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PENDING_SALES, 'readwrite');
      const store = tx.objectStore(STORE_PENDING_SALES);
      store.put(sale);

      tx.oncomplete = () => resolve();
      tx.onerror = (err) => reject(err);
    });
  }

  /**
   * Get all unsynced sales sorted oldest-first
   */
  async getUnsyncedSales(): Promise<PendingSale[]> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PENDING_SALES, 'readonly');
      const store = tx.objectStore(STORE_PENDING_SALES);
      const req = store.getAll();

      req.onsuccess = () => {
        const sales = ((req.result || []) as PendingSale[])
          .filter((s) => !s.isSynced)
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        resolve(sales);
      };
      req.onerror = (err) => reject(err);
    });
  }

  /**
   * Count unsynced pending offline sales
   */
  async getPendingCount(): Promise<number> {
    const unsynced = await this.getUnsyncedSales();
    return unsynced.length;
  }

  /**
   * Mark sale as successfully synced (remove from pending queue)
   */
  async markSaleAsSynced(saleId: string): Promise<void> {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PENDING_SALES, 'readwrite');
      const store = tx.objectStore(STORE_PENDING_SALES);
      store.delete(saleId);

      tx.oncomplete = () => resolve();
      tx.onerror = (err) => reject(err);
    });
  }

  /**
   * Synchronize all queued offline sales with concurrency lock to prevent duplicate submissions
   */
  async syncPendingSales(
    submitFn: (sale: PendingSale) => Promise<void>
  ): Promise<{ synced: number; failed: number }> {
    if (this.syncing) return { synced: 0, failed: 0 };
    this.syncing = true;
    let synced = 0;
    let failed = 0;

    try {
      const pending = await this.getUnsyncedSales();
      for (const sale of pending) {
        try {
          await submitFn(sale);
          await this.markSaleAsSynced(sale.id);
          synced++;
        } catch (err) {
          console.error(`Offline sale sync failed (${sale.id}):`, err);
          failed++;
        }
      }
    } finally {
      this.syncing = false;
    }

    return { synced, failed };
  }
}

export const offlineSync = new OfflineSyncEngine();
