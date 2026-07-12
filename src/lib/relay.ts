import { createId, professions } from './defaults';
import type { RelayEntry } from './types';

const absentWords = ['不来', '请假', '参加不了', '不参加', '没空', '鸽', '缺席'];
const noiseWords = ['接龙', '报名', '帮战', '名单', '如下', '复制'];

export function cleanRelayPlayerName(value: string) {
  return value
    .replace(/^[\s\d一二三四五六七八九十百千万、.．)）(（-]+/, '')
    .replace(/[:：].*$/, '')
    .replace(/[\s、,，.．:：;；|/\\_-]+$/, '')
    .trim();
}

export function cleanRelayRemark(value: string) {
  const cleaned = value
    .trim()
    .replace(/^\d+(?:[.．]\d+)*(?:[.．、:：)）-]\s*|\s+)/, '')
    .replace(/^[\s、,，.．:：;；|/\\_-]+|[\s、,，.．:：;；|/\\_-]+$/g, '');
  return /^[\d\s.,，。:：-]+$/.test(cleaned) ? '' : cleaned;
}

export function parseRelayText(text: string, knownProfessions = professions) {
  const seen = new Set<string>();
  const entries: RelayEntry[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const raw = rawLine.trim();
    if (!raw || noiseWords.some((word) => raw.length < 12 && raw.includes(word))) continue;
    const content = raw.replace(/^[\s\d一二三四五六七八九十百千万、.．)）(（-]+/, '').trim();
    const attending = !absentWords.some((word) => raw.includes(word));
    const profession = knownProfessions.find((item) => content.includes(item)) ?? '';
    let name = content.replace(profession, '');
    for (const word of absentWords) name = name.replace(word, '');
    name = cleanRelayPlayerName(name).split(/\s+/)[0]?.trim() ?? '';
    if (!name || seen.has(name)) continue;
    seen.add(name);
    entries.push({
      id: createId('relay'),
      playerName: name,
      profession,
      remark: cleanRelayRemark(content.replace(name, '').replace(profession, '')),
      attending,
      raw,
    });
  }
  return entries;
}

export function mergeRelayHistory(history: RelayEntry[], entries: RelayEntry[]) {
  const next = [...entries, ...history];
  const seen = new Set<string>();
  return next
    .filter((entry) => {
      const key = `${entry.playerName}:${entry.raw}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);
}
