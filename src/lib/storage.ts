import { defaultSettings } from './defaults';
import type { BattleStatsSnapshot, LocalBackup, LocalSettings, PlayerIdentity, RegistrationEvent, RelayEntry } from './types';

const dbName = 'nshxmb-local-v1';
const dbVersion = 2;
const stores = ['battleSnapshots', 'leagueSnapshots', 'registrationEvents'] as const;
const settingsKey = 'nshxmb_settings_v1';
const relayHistoryKey = 'nshxmb_relay_history_v1';
const mappingKey = 'nshxmb_column_mapping_v1';
const playerIdentitiesKey = 'nshxmb_player_identities_v1';

type StoreName = (typeof stores)[number];

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of stores) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function tx<T>(storeName: StoreName, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = run(transaction.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
}

export async function listStore<T>(storeName: StoreName) {
  return tx<T[]>(storeName, 'readonly', (store) => store.getAll());
}

export async function getStore<T>(storeName: StoreName, id: string) {
  return tx<T | undefined>(storeName, 'readonly', (store) => store.get(id));
}

export async function putStore<T extends { id: string }>(storeName: StoreName, value: T) {
  await tx<IDBValidKey>(storeName, 'readwrite', (store) => store.put(value));
  return value;
}

export async function deleteStore(storeName: StoreName, id: string) {
  await tx<undefined>(storeName, 'readwrite', (store) => store.delete(id));
}

export const battleStore = {
  list: () => listStore<BattleStatsSnapshot>('battleSnapshots'),
  put: (snapshot: BattleStatsSnapshot) => putStore('battleSnapshots', snapshot),
  delete: (id: string) => deleteStore('battleSnapshots', id),
};

export const leagueStore = {
  list: () => listStore<BattleStatsSnapshot>('leagueSnapshots'),
  put: (snapshot: BattleStatsSnapshot) => putStore('leagueSnapshots', snapshot),
  delete: (id: string) => deleteStore('leagueSnapshots', id),
};

export const eventStore = {
  list: () => listStore<RegistrationEvent>('registrationEvents'),
  get: (id: string) => getStore<RegistrationEvent>('registrationEvents', id),
  put: (event: RegistrationEvent) => putStore('registrationEvents', event),
  delete: (id: string) => deleteStore('registrationEvents', id),
};

export function loadSettings(): LocalSettings {
  try {
    const raw = localStorage.getItem(settingsKey);
    return raw ? { ...defaultSettings, ...JSON.parse(raw) } : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(settings: LocalSettings) {
  localStorage.setItem(settingsKey, JSON.stringify(settings));
}

export function loadRelayHistory(): RelayEntry[] {
  try {
    const raw = localStorage.getItem(relayHistoryKey);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveRelayHistory(entries: RelayEntry[]) {
  localStorage.setItem(relayHistoryKey, JSON.stringify(entries.slice(0, 20)));
}

export function loadSavedMapping() {
  try {
    return JSON.parse(localStorage.getItem(mappingKey) ?? '{}');
  } catch {
    return {};
  }
}

export function saveMapping(mapping: Record<string, string>) {
  localStorage.setItem(mappingKey, JSON.stringify(mapping));
}

export function loadPlayerIdentities(): PlayerIdentity[] {
  try {
    return JSON.parse(localStorage.getItem(playerIdentitiesKey) ?? '[]');
  } catch {
    return [];
  }
}

export function savePlayerIdentities(identities: PlayerIdentity[]) {
  localStorage.setItem(playerIdentitiesKey, JSON.stringify(identities));
}

export async function exportBackup(): Promise<LocalBackup> {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    relayHistory: loadRelayHistory(),
    battleSnapshots: await battleStore.list(),
    leagueSnapshots: await leagueStore.list(),
    registrationEvents: await eventStore.list(),
    playerIdentities: loadPlayerIdentities(),
  };
}

export async function importBackup(backup: LocalBackup, mode: 'merge' | 'replace') {
  if (backup.version !== 1) throw new Error('不支持的备份版本');
  if (mode === 'replace') {
    const snapshots = await battleStore.list();
    const leagueSnapshots = await leagueStore.list();
    const events = await eventStore.list();
    await Promise.all([...snapshots.map((item) => battleStore.delete(item.id)), ...leagueSnapshots.map((item) => leagueStore.delete(item.id)), ...events.map((item) => eventStore.delete(item.id))]);
  }
  saveSettings(backup.settings);
  saveRelayHistory(backup.relayHistory ?? []);
  savePlayerIdentities(backup.playerIdentities ?? []);
  await Promise.all([
    ...(backup.battleSnapshots ?? []).map((snapshot) => battleStore.put(snapshot)),
    ...(backup.leagueSnapshots ?? []).map((snapshot) => leagueStore.put(snapshot)),
    ...(backup.registrationEvents ?? []).map((event) => eventStore.put(event)),
  ]);
}
