import { describe, expect, it } from 'vitest';
import { aggregateRecords, battleCriminals, canonicalPlayerName, linkPlayerAlias, playerNameSuggestions, playerRadar, recordsForPlayer, resolvePlayerAbbreviation } from './battleInsights';
import { parseBattleFileIdentity } from './battleFile';
import type { BattleRecord, BattleStatsSnapshot } from './types';

function record(playerName: string, patch: Partial<BattleRecord> = {}): BattleRecord {
  return {
    id: playerName,
    playerName,
    guildSide: '甲',
    profession: '碎梦',
    kills: 10,
    seriousInjury: 3,
    assists: 20,
    deaths: 3,
    damage: 1000,
    healing: 0,
    takenDamage: 900,
    buildingDamage: 300,
    towersDestroyed: 0,
    revivals: 0,
    boneBurning: 0,
    sourceFile: 'test.csv',
    flags: [],
    ...patch,
  };
}

describe('battle insights', () => {
  it('extracts the date and battle id from NetEase filenames', () => {
    expect(parseBattleFileIdentity('20260710_195431_天涯小卖部_花伴倾城.csv')).toMatchObject({
      battleDate: '20260710',
      battleId: '195431',
      battleKey: '20260710_195431',
    });
  });

  it('links renamed players and aggregates their history', () => {
    const identities = linkPlayerAlias([], '新名字', '旧名字');
    expect(canonicalPlayerName('旧名字', identities)).toBe('新名字');
    const snapshots = [
      { id: '1', records: [record('旧名字', { kills: 3 })] },
      { id: '2', records: [record('新名字', { kills: 7 })] },
    ] as BattleStatsSnapshot[];
    const matches = recordsForPlayer(snapshots, '新名字', identities);
    expect(matches).toHaveLength(2);
    expect(aggregateRecords(matches.map((item) => item.record)).kills).toBe(10);
  });

  it('builds bounded radar scores and identifies high-death low-KDA players', () => {
    const records = [record('稳健', { deaths: 1, kills: 20, assists: 40 }), record('高危', { deaths: 15, kills: 1, assists: 2 })];
    const radar = playerRadar(records[0], records);
    expect(radar.values).toHaveLength(5);
    expect(radar.values.every((item) => item.value >= 0 && item.value <= 100)).toBe(true);
    expect(battleCriminals(records)[0].playerName).toBe('高危');
  });

  it('does not punish a tower specialist solely for deaths and detects conflicting healer output', () => {
    const records = [
      record('常规', { deaths: 3, damage: 3000, buildingDamage: 500, healing: 0 }),
      record('拆塔', { deaths: 12, kills: 0, damage: 100, buildingDamage: 30000, healing: 0 }),
      record('异常治疗', { profession: '素问', deaths: 5, damage: 9000, buildingDamage: 8000, healing: 12000, takenDamage: 1000 }),
    ];
    const criminals = battleCriminals(records).map((item) => item.playerName);
    expect(criminals).not.toContain('拆塔');
    expect(criminals).toContain('异常治疗');
  });

  it('suggests and resolves unique player abbreviations', () => {
    const names = ['卖火烧的云老板', '卖牛奶的纯老板'];
    expect(playerNameSuggestions('云老板', names)).toEqual(['卖火烧的云老板']);
    expect(resolvePlayerAbbreviation('云老板', names)).toBe('卖火烧的云老板');
  });
});
