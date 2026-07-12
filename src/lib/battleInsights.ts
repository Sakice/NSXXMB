import type { BattleRecord, BattleStatsSnapshot, PlayerIdentity } from './types';
import { calculateKda } from './csv';

function nameKey(name: string) {
  return name.trim().toLocaleLowerCase();
}

export function canonicalPlayerName(name: string, identities: PlayerIdentity[]) {
  const key = nameKey(name);
  const identity = identities.find((item) => nameKey(item.canonicalName) === key || item.aliases.some((alias) => nameKey(alias) === key));
  return identity?.canonicalName ?? name.trim();
}

export function linkPlayerAlias(identities: PlayerIdentity[], canonicalName: string, alias: string): PlayerIdentity[] {
  const canonical = canonicalName.trim();
  const oldName = alias.trim();
  if (!canonical || !oldName || nameKey(canonical) === nameKey(oldName)) return identities;
  const withoutAlias = identities
    .map((identity) => ({ ...identity, aliases: identity.aliases.filter((item) => nameKey(item) !== nameKey(oldName)) }))
    .filter((identity) => identity.aliases.length || nameKey(identity.canonicalName) !== nameKey(oldName));
  const existing = withoutAlias.find((identity) => nameKey(identity.canonicalName) === nameKey(canonical));
  if (existing) {
    return withoutAlias.map((identity) => identity.id === existing.id
      ? { ...identity, aliases: [...new Set([...identity.aliases, oldName])], updatedAt: new Date().toISOString() }
      : identity);
  }
  return [...withoutAlias, {
    id: `identity-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    canonicalName: canonical,
    aliases: [oldName],
    updatedAt: new Date().toISOString(),
  }];
}

export function recordsForPlayer(snapshots: BattleStatsSnapshot[], playerName: string, identities: PlayerIdentity[]) {
  const canonical = canonicalPlayerName(playerName, identities);
  return snapshots.flatMap((snapshot) => snapshot.records
    .filter((record) => canonicalPlayerName(record.playerName, identities) === canonical)
    .map((record) => ({ snapshot, record })));
}

export function aggregateRecords(records: BattleRecord[]): BattleRecord {
  const first = records[0];
  const aggregate: BattleRecord = {
    id: 'aggregate',
    playerName: first?.playerName ?? '',
    guildSide: first?.guildSide ?? '',
    profession: first?.profession ?? '',
    sourceFile: '',
    flags: [],
    kills: 0,
    seriousInjury: 0,
    assists: 0,
    deaths: 0,
    damage: 0,
    healing: 0,
    takenDamage: 0,
    buildingDamage: 0,
    towersDestroyed: 0,
    revivals: 0,
    boneBurning: 0,
  };
  for (const record of records) {
    for (const key of ['kills', 'seriousInjury', 'assists', 'deaths', 'damage', 'healing', 'takenDamage', 'buildingDamage', 'towersDestroyed', 'revivals', 'boneBurning'] as const) {
      aggregate[key] += record[key];
    }
  }
  return aggregate;
}

function ratioScore(value: number, average: number) {
  if (average <= 0) return value > 0 ? 75 : 50;
  return Math.max(0, Math.min(100, (value / average) * 50));
}

export function playerRadar(record: BattleRecord, guildRecords: BattleRecord[]) {
  const average = (getter: (item: BattleRecord) => number) => guildRecords.reduce((sum, item) => sum + getter(item), 0) / Math.max(1, guildRecords.length);
  const deathAverage = average((item) => item.deaths);
  const survival = record.deaths <= 0 ? 100 : Math.max(0, Math.min(100, (deathAverage / record.deaths) * 50));
  const values = [
    { label: '人伤', value: ratioScore(record.damage, average((item) => item.damage)) },
    { label: '生存', value: survival },
    { label: '辅助', value: ratioScore(record.assists + record.healing / 100_000, average((item) => item.assists + item.healing / 100_000)) },
    { label: '击杀', value: ratioScore(record.kills, average((item) => item.kills)) },
    { label: '塔伤', value: ratioScore(record.buildingDamage, average((item) => item.buildingDamage)) },
  ];
  return { values, score: values.reduce((sum, item) => sum + item.value, 0) / values.length };
}

export function battleCriminals(records: BattleRecord[]) {
  if (!records.length) return [];
  const mean = (pick: (record: BattleRecord) => number) => records.reduce((sum, record) => sum + pick(record), 0) / records.length;
  const averages = {
    deaths: mean((record) => record.deaths),
    damage: mean((record) => record.damage),
    healing: mean((record) => record.healing),
    tower: mean((record) => record.buildingDamage),
    kda: mean((record) => calculateKda(record)),
    contribution: mean((record) => record.damage + record.buildingDamage + Math.max(0, record.healing - record.takenDamage)),
  };
  return records
    .map((record) => {
      const pureHealing = Math.max(0, record.healing - record.takenDamage);
      const contribution = record.damage + record.buildingDamage + pureHealing;
      const healer = record.profession === '素问' || record.profession === '鸿音';
      const conflictingHealerBuild = healer && record.healing > averages.healing && (record.damage > averages.damage || record.buildingDamage > averages.tower);
      const lowContribution = contribution < averages.contribution * .35;
      const penalty = record.deaths * 1.5
        + (lowContribution ? 4 : 0)
        + (conflictingHealerBuild ? 3 : 0)
        - Math.min(3, record.buildingDamage / Math.max(1, averages.tower))
        - Math.min(3, pureHealing / Math.max(1, averages.healing));
      const highDeathsWithoutContribution = record.deaths > averages.deaths * 1.35
        && (contribution < averages.contribution * .8 || (calculateKda(record) < averages.kda * .6 && contribution < averages.contribution * 1.2));
      return { record, penalty, suspicious: lowContribution || conflictingHealerBuild || highDeathsWithoutContribution };
    })
    .filter((item) => item.suspicious)
    .sort((a, b) => b.penalty - a.penalty)
    .slice(0, 3)
    .map(({ record }) => record);
}

export function playerNameSuggestions(input: string, candidates: string[]) {
  const query = nameKey(input);
  if (!query) return [];
  return [...new Set(candidates)]
    .filter((candidate) => {
      const key = nameKey(candidate);
      return key.includes(query) || query.includes(key);
    })
    .sort((a, b) => Math.abs(a.length - input.length) - Math.abs(b.length - input.length));
}

export function resolvePlayerAbbreviation(input: string, candidates: string[]) {
  const exact = candidates.find((candidate) => nameKey(candidate) === nameKey(input));
  if (exact) return exact;
  const suggestions = playerNameSuggestions(input, candidates);
  return suggestions.length === 1 ? suggestions[0] : input.trim();
}

export function professionHistory(playerName: string, records: BattleRecord[]) {
  return [...new Set(records.filter((record) => nameKey(record.playerName) === nameKey(playerName) && record.profession).map((record) => record.profession))];
}
