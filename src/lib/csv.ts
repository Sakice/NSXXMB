import type { BattleField, BattleRecord, BattleStatsSnapshot, ColumnMapping, SummaryStats } from './types';
import { createId } from './defaults';
import { parseBattleFileIdentity } from './battleFile';

const aliases: Record<BattleField, string[]> = {
  playerName: ['名字', '角色名', '玩家', '玩家名', '玩家名字', '昵称', '名称'],
  guildSide: ['帮会', '阵营', '帮派', '势力', '所属帮会', '帮会名'],
  profession: ['职业', '流派', '门派'],
  kills: ['击杀', '击杀数', '击败', '击败数', '击败/清泉'],
  seriousInjury: ['重伤', '击倒', '重伤数'],
  assists: ['助攻', '助攻数'],
  deaths: ['死亡', '死亡数', '阵亡'],
  damage: ['对玩家伤害', '伤害', '伤害量', '人伤', '输出'],
  healing: ['治疗值', '治疗', '治疗量', '奶量'],
  takenDamage: ['承伤', '承受伤害', '受伤'],
  buildingDamage: ['对建筑伤害', '建筑伤害', '塔伤', '拆塔伤害'],
  towersDestroyed: ['破塔', '拆塔', '破塔数'],
  revivals: ['复活/清泉', '化羽/清泉', '复活', '救人', '复活数', '化羽'],
  boneBurning: ['焚骨', '焚骨数'],
};

export const battleFieldLabels: Record<BattleField, string> = {
  playerName: '玩家名',
  guildSide: '帮会',
  profession: '职业',
  kills: '击杀',
  seriousInjury: '重伤',
  assists: '助攻',
  deaths: '死亡',
  damage: '伤害',
  healing: '治疗',
  takenDamage: '承伤',
  buildingDamage: '建筑伤害',
  towersDestroyed: '破塔',
  revivals: '复活/清泉',
  boneBurning: '焚骨',
};

function normalizeHeader(value: string) {
  return value.replace(/\s+/g, '').replace(/[()（）【】[\]_:：/\\-]/g, '').toLowerCase();
}

export function detectEncoding(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (!utf8.includes('\uFFFD') && /[\u4e00-\u9fff]/.test(utf8.slice(0, 1000))) return 'utf-8';
  return 'gb18030';
}

export function decodeCsv(buffer: ArrayBuffer) {
  const encoding = detectEncoding(buffer);
  try {
    return new TextDecoder(encoding).decode(buffer);
  } catch {
    return new TextDecoder('utf-8').decode(buffer);
  }
}

export function parseCsv(text: string) {
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && quoted && next === '"') {
      cell += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((item) => item !== '')) matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((item) => item !== '')) matrix.push(row);
  const detectedHeaders = matrix
    .map((cells, index) => (isPlayerHeaderRow(cells) ? index : -1))
    .filter((index) => index >= 0);
  const headerIndexes = detectedHeaders.length ? detectedHeaders : matrix.length ? [0] : [];
  const headers: string[] = [];
  const records: Array<Record<string, string>> = [];
  const guildSides: string[] = [];
  let declaredPlayerCount = 0;

  headerIndexes.forEach((headerIndex, segmentIndex) => {
    const sourceHeaders = matrix[headerIndex] ?? [];
    const metadataRow = headerIndex > 0 && isMetadataRow(matrix[headerIndex - 1]) ? matrix[headerIndex - 1] : undefined;
    const metadataGuild = metadataRow?.[0]?.trim() ?? '';
    const hasGuildColumn = sourceHeaders.some((header) => aliases.guildSide.some((name) => normalizeHeader(header).includes(normalizeHeader(name))));
    for (const header of sourceHeaders) if (!headers.includes(header)) headers.push(header);
    if (metadataGuild && !hasGuildColumn && !headers.includes('帮会')) headers.push('帮会');
    if (metadataGuild && !guildSides.includes(metadataGuild)) guildSides.push(metadataGuild);
    declaredPlayerCount += parseNumber(metadataRow?.[1]);

    const nextHeaderIndex = headerIndexes[segmentIndex + 1] ?? matrix.length;
    const dataEnd = nextHeaderIndex < matrix.length && isMetadataRow(matrix[nextHeaderIndex - 1]) ? nextHeaderIndex - 1 : nextHeaderIndex;
    for (const values of matrix.slice(headerIndex + 1, dataEnd)) {
      if (isMetadataRow(values) || isPlayerHeaderRow(values)) continue;
      const record = Object.fromEntries(sourceHeaders.map((header, index) => [header, values[index] ?? '']));
      if (metadataGuild && !hasGuildColumn) record['帮会'] = metadataGuild;
      records.push(record);
    }
  });

  return {
    headers,
    rows: records,
    metadata: {
      guildSide: guildSides[0] ?? '',
      guildSides,
      declaredPlayerCount,
    },
  };
}

function isPlayerHeaderRow(cells: string[]) {
  const firstCell = normalizeHeader(cells[0] ?? '');
  return cells.length > 2 && aliases.playerName.some((name) => firstCell === normalizeHeader(name));
}

function isMetadataRow(cells: string[]) {
  return cells.length === 2 && Boolean(cells[0]?.trim()) && /^\d+$/.test(cells[1]?.trim() ?? '');
}

function isExcludedBattleHeader(header: string) {
  return normalizeHeader(header).includes('卸甲');
}

function mappedFieldForHeader(header: string) {
  if (isExcludedBattleHeader(header)) return '';
  const normalized = normalizeHeader(header);
  const exact = Object.entries(aliases).find(([, names]) => names.some((name) => normalized === normalizeHeader(name)));
  const match =
    exact ??
    Object.entries(aliases)
      .sort((a, b) => Math.max(...b[1].map((name) => name.length)) - Math.max(...a[1].map((name) => name.length)))
      .find(([, names]) => names.some((name) => normalized.includes(normalizeHeader(name))));
  return (match?.[0] as BattleField | undefined) ?? '';
}

export function detectMapping(headers: string[], saved: ColumnMapping = {}) {
  const result: ColumnMapping = {};
  const used = new Set<BattleField>();
  for (const header of headers) {
    const savedField = saved[header] || '';
    const automaticField = mappedFieldForHeader(header);
    const field = isExcludedBattleHeader(header) ? '' : automaticField || savedField;
    if (field && !used.has(field)) {
      result[header] = field;
      used.add(field);
    } else {
      result[header] = '';
    }
  }
  return result;
}

export function parseNumber(value: unknown) {
  const text = String(value ?? '').trim().replace(/,/g, '');
  if (!text || text === '-') return 0;
  const first = text.includes('/') ? text.split('/')[0] : text;
  const valueNumber = Number(first.replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(valueNumber)) return 0;
  if (first.includes('亿')) return valueNumber * 100_000_000;
  if (first.includes('万')) return valueNumber * 10_000;
  return valueNumber;
}

export function calculateKda(record: Pick<BattleRecord, 'kills' | 'deaths' | 'assists'>) {
  return (record.kills + record.assists) / Math.max(1, record.deaths);
}

export function updateColumnMapping(
  mapping: ColumnMapping,
  header: string,
  field: BattleField | '',
): ColumnMapping {
  const next = { ...mapping };
  if (field) {
    for (const [column, mappedField] of Object.entries(next)) {
      if (column !== header && mappedField === field) next[column] = '';
    }
  }
  next[header] = field;
  return next;
}

function valueFor(row: Record<string, string>, mapping: ColumnMapping, field: BattleField) {
  const column = Object.entries(mapping).find(([, mapped]) => mapped === field)?.[0];
  return column ? row[column] : '';
}

export function rowsToRecords(rows: Record<string, string>[], mapping: ColumnMapping, sourceFile: string) {
  return rows
    .map((row, index): BattleRecord => {
      const name = String(valueFor(row, mapping, 'playerName') || `未命名-${index + 1}`).trim();
      const rawProfession = String(valueFor(row, mapping, 'profession') || '').trim();
      const profession = /^(nil|null|undefined|-)$/i.test(rawProfession) ? '' : rawProfession;
      const guildSide = String(valueFor(row, mapping, 'guildSide') || '').trim();
      const seriousInjury = parseNumber(valueFor(row, mapping, 'seriousInjury'));
      const hasDeathsColumn = Object.values(mapping).includes('deaths');
      const record: BattleRecord = {
        id: `battle-${index}`,
        playerName: name,
        guildSide,
        profession,
        kills: parseNumber(valueFor(row, mapping, 'kills')),
        seriousInjury,
        assists: parseNumber(valueFor(row, mapping, 'assists')),
        deaths: hasDeathsColumn ? parseNumber(valueFor(row, mapping, 'deaths')) : seriousInjury,
        damage: parseNumber(valueFor(row, mapping, 'damage')),
        healing: parseNumber(valueFor(row, mapping, 'healing')),
        takenDamage: parseNumber(valueFor(row, mapping, 'takenDamage')),
        buildingDamage: parseNumber(valueFor(row, mapping, 'buildingDamage')),
        towersDestroyed: parseNumber(valueFor(row, mapping, 'towersDestroyed')),
        revivals: parseNumber(valueFor(row, mapping, 'revivals')),
        boneBurning: parseNumber(valueFor(row, mapping, 'boneBurning')),
        sourceFile,
        flags: [],
      };
      if (!profession) record.flags.push('职业为空或文件未提供');
      if (!guildSide) record.flags.push('帮会为空或文件未提供');
      return record;
    })
    .filter((record) => record.playerName.trim());
}

function blankSummary(guildSide: string): SummaryStats {
  return {
    guildSide,
    playerCount: 0,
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
}

export function summarize(records: BattleRecord[]) {
  const guildMap = new Map<string, SummaryStats>();
  const professionMap = new Map<string, { profession: string; count: number; damage: number; kills: number }>();
  for (const record of records) {
    const guild = record.guildSide || '帮会未提供';
    const summary = guildMap.get(guild) ?? blankSummary(guild);
    summary.playerCount += 1;
    for (const key of [
      'kills',
      'seriousInjury',
      'assists',
      'deaths',
      'damage',
      'healing',
      'takenDamage',
      'buildingDamage',
      'towersDestroyed',
      'revivals',
      'boneBurning',
    ] as const) {
      summary[key] += record[key];
    }
    guildMap.set(guild, summary);
    const profession = record.profession || '职业未提供';
    const prof = professionMap.get(profession) ?? { profession, count: 0, damage: 0, kills: 0 };
    prof.count += 1;
    prof.damage += record.damage;
    prof.kills += record.kills;
    professionMap.set(profession, prof);
  }
  return {
    guilds: [...guildMap.values()].sort((a, b) => b.damage - a.damage),
    professions: [...professionMap.values()].sort((a, b) => b.count - a.count),
  };
}

export function createSnapshot(
  sourceFile: string,
  mapping: ColumnMapping,
  rows: Record<string, string>[],
  metadata?: { declaredPlayerCount?: number; guildSides?: string[] },
) {
  const records = rowsToRecords(rows, mapping, sourceFile);
  const { guilds, professions } = summarize(records);
  for (const guildSide of metadata?.guildSides ?? []) {
    if (!guilds.some((guild) => guild.guildSide === guildSide)) guilds.push(blankSummary(guildSide));
  }
  guilds.sort((a, b) => b.damage - a.damage);
  const warnings: string[] = [];
  if (!Object.values(mapping).includes('playerName')) warnings.push('未映射玩家名列，将使用行号生成名称。');
  if (!Object.values(mapping).includes('guildSide')) warnings.push('未映射帮会列，联赛分析会受限。');
  if (!Object.values(mapping).includes('profession')) warnings.push('未映射职业列，职业分布和排表职业识别会受限。');
  if (!Object.values(mapping).includes('buildingDamage') && !Object.values(mapping).includes('towersDestroyed')) {
    warnings.push('当前 CSV 未包含建筑伤害或破塔列，塔伤/拆塔无法统计。');
  }
  const mappedFields = Object.values(mapping).filter((field): field is BattleField => Boolean(field));
  const duplicateFields = [...new Set(mappedFields.filter((field, index) => mappedFields.indexOf(field) !== index))];
  if (duplicateFields.length) warnings.push(`存在重复字段映射：${duplicateFields.map((field) => battleFieldLabels[field]).join('、')}。`);
  if (!records.length) warnings.push('没有可统计的玩家记录，请检查 CSV 内容和字段映射。');
  const missingProfessionCount = records.filter((record) => !record.profession).length;
  if (missingProfessionCount) warnings.push(`${missingProfessionCount} 条记录的职业为空或原文件值为 nil，统一显示为“职业未提供”。`);
  if (metadata?.declaredPlayerCount && metadata.declaredPlayerCount !== records.length) {
    warnings.push(`文件声明 ${metadata.declaredPlayerCount} 人，实际读取 ${records.length} 条玩家记录。统计以实际记录为准。`);
  }
  const identity = parseBattleFileIdentity(sourceFile);
  return {
    id: createId('snapshot'),
    sourceFile,
    createdAt: new Date().toISOString(),
    mapping,
    records,
    guilds,
    professions,
    warnings,
    ...identity,
  } satisfies BattleStatsSnapshot;
}

export function toCsv(rows: Array<Record<string, unknown>>) {
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value: unknown) => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.join(','), ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))].join('\r\n');
}
