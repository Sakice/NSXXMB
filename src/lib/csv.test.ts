import { describe, expect, it } from 'vitest';
import { calculateKda, createSnapshot, detectMapping, parseCsv, parseNumber, updateColumnMapping } from './csv';

describe('csv logic', () => {
  it('parses quoted csv cells', () => {
    const result = parseCsv('名字,伤害,备注\r\n玩家甲,"1,234","一队,主力"');
    expect(result.headers).toEqual(['名字', '伤害', '备注']);
    expect(result.rows[0]).toMatchObject({ 名字: '玩家甲', 伤害: '1,234', 备注: '一队,主力' });
  });

  it('recognizes NetEase metadata before the real header', () => {
    const result = parseCsv('"天涯小卖部","60"\r\n"玩家名字","职业","击败/清泉","重伤","人伤卸甲"\r\n"焦糖奶芙茶","潮光","2/2","13","99"');
    expect(result.headers).toContain('帮会');
    expect(result.metadata).toMatchObject({ guildSide: '天涯小卖部', guildSides: ['天涯小卖部'], declaredPlayerCount: 60 });
    expect(result.rows[0]).toMatchObject({ 玩家名字: '焦糖奶芙茶', 帮会: '天涯小卖部' });
    const mapping = detectMapping(result.headers);
    expect(mapping['击败/清泉']).toBe('kills');
    expect(mapping['重伤']).toBe('seriousInjury');
    expect(mapping['人伤卸甲']).toBe('');
    const snapshot = createSnapshot('real.csv', mapping, result.rows);
    expect(snapshot.records[0]).toMatchObject({ kills: 2, seriousInjury: 13, deaths: 13 });
  });

  it('maps exact NetEase combat columns without mixing armor-break values', () => {
    const headers = ['对玩家伤害', '人伤卸甲', '对建筑伤害', '破塔卸甲', '复活/清泉', '焚骨'];
    const mapping = detectMapping(headers);
    expect(mapping).toMatchObject({
      对玩家伤害: 'damage',
      人伤卸甲: '',
      对建筑伤害: 'buildingDamage',
      破塔卸甲: '',
      '复活/清泉': 'revivals',
      焚骨: 'boneBurning',
    });
  });

  it('prefers known NetEase columns over stale saved mappings', () => {
    const mapping = detectMapping(['职业', '帮会', '对玩家伤害'], { 职业: 'kills', 帮会: 'assists', 对玩家伤害: 'healing' });
    expect(mapping).toEqual({ 职业: 'profession', 帮会: 'guildSide', 对玩家伤害: 'damage' });
  });

  it('combines both guild sections from one exported match', () => {
    const result = parseCsv('"甲方","2"\n"玩家名字","职业","击败/清泉","重伤"\n玩家甲,碎梦,3/0,1\nB,素问,0/0,2\n"乙方","1"\n"玩家名字","职业","击败/清泉","重伤"\nC,九灵,4/0,3');
    expect(result.rows).toHaveLength(3);
    expect(result.metadata).toMatchObject({ guildSides: ['甲方', '乙方'], declaredPlayerCount: 3 });
    expect(result.rows.map((row) => row['帮会'])).toEqual(['甲方', '甲方', '乙方']);
  });

  it('warns when declared and actual player counts differ', () => {
    const result = parseCsv('"甲方","2"\n"玩家名字","职业","击败","重伤"\nA,nil,3,1');
    const snapshot = createSnapshot('incomplete.csv', detectMapping(result.headers), result.rows, result.metadata);
    expect(snapshot.records[0].profession).toBe('');
    expect(snapshot.warnings).toContain('文件声明 2 人，实际读取 1 条玩家记录。统计以实际记录为准。');
  });

  it('keeps a zero-player guild section for league comparison', () => {
    const result = parseCsv('"甲方","1"\n"玩家名字","击败","重伤"\nA,3,1\n"乙方","0"\n"玩家名字","击败","重伤"');
    const snapshot = createSnapshot('zero-side.csv', detectMapping(result.headers), result.rows, result.metadata);
    expect(snapshot.records).toHaveLength(1);
    expect(snapshot.guilds.map((guild) => [guild.guildSide, guild.playerCount])).toEqual([['甲方', 1], ['乙方', 0]]);
  });

  it('detects common battle columns', () => {
    const mapping = detectMapping(['角色名', '帮会', '职业', '击杀数', '人伤', '建筑伤害']);
    expect(mapping['角色名']).toBe('playerName');
    expect(mapping['帮会']).toBe('guildSide');
    expect(mapping['人伤']).toBe('damage');
    expect(mapping['建筑伤害']).toBe('buildingDamage');
  });

  it('normalizes numeric values', () => {
    expect(parseNumber('1,234')).toBe(1234);
    expect(parseNumber('7/10')).toBe(7);
    expect(parseNumber('1.25万')).toBe(12500);
    expect(parseNumber('0.8亿')).toBe(80000000);
    expect(parseNumber('-')).toBe(0);
  });

  it('keeps each mapped field unique', () => {
    const mapping = updateColumnMapping({ A: 'kills', B: 'assists' }, 'B', 'kills');
    expect(mapping).toEqual({ A: '', B: 'kills' });
  });

  it('calculates KDA with zero-death protection', () => {
    expect(calculateKda({ kills: 5, deaths: 0, assists: 7 })).toBe(12);
    expect(calculateKda({ kills: 5, deaths: 2, assists: 7 })).toBe(6);
  });

  it('builds battle summaries', () => {
    const rows = parseCsv('玩家,帮会,职业,击杀,伤害\nA,甲,碎梦,3,1000\nB,乙,素问,1,500').rows;
    const mapping = detectMapping(['玩家', '帮会', '职业', '击杀', '伤害']);
    const snapshot = createSnapshot('test.csv', mapping, rows);
    expect(snapshot.records).toHaveLength(2);
    expect(snapshot.guilds[0].damage).toBe(1000);
  });
});
