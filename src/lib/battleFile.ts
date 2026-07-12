export function parseBattleFileIdentity(fileName: string) {
  const stem = fileName.replace(/\.csv$/i, '');
  const parts = stem.split('_').map((part) => part.trim()).filter(Boolean);
  const battleDate = parts[0] ?? '';
  const battleId = parts[1] ?? '';
  const valid = /^\d{6,8}$/.test(battleDate) && /^\d+$/.test(battleId);
  return {
    battleDate: valid ? battleDate : '',
    battleId: valid ? battleId : '',
    battleKey: valid ? `${battleDate}_${battleId}` : stem.toLocaleLowerCase(),
  };
}

export function battleHistorySortValue(item: { sourceFile: string; createdAt: string; battleDate?: string; battleId?: string }) {
  const identity = parseBattleFileIdentity(item.sourceFile);
  const date = item.battleDate || identity.battleDate;
  const battleId = item.battleId || identity.battleId;
  if (date && battleId) return `${date.padEnd(8, '0').slice(0, 8)}${battleId.padEnd(6, '0').slice(0, 6)}`;
  return item.createdAt;
}

export function sortBattleHistory<T extends { sourceFile: string; createdAt: string; battleDate?: string; battleId?: string }>(items: T[]) {
  return [...items].sort((a, b) => battleHistorySortValue(b).localeCompare(battleHistorySortValue(a)) || b.createdAt.localeCompare(a.createdAt));
}
