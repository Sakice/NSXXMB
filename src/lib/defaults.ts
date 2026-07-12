import type { LocalSettings, TeamConfig } from './types';

export const professions = [
  '碎梦',
  '血河',
  '神相',
  '九灵',
  '铁衣',
  '素问',
  '龙吟',
  '玄机',
  '鸿音',
  '沧澜',
  '潮光',
];

export const ultimateSkills = [
  '剑破乾坤',
  '万剑诀落英',
  '九天雷引',
  '冰火绝灭',
  '凛夜飒雪',
  '兵锋现世',
  '千手难防',
  '倒醉乾坤',
  '一剑无迹',
];

export const groupHeroes = [
  '不动禅心',
  '净世莲华',
  '云阔天流',
  '云影濯香',
  '凤成天锦',
  '自在飞花',
  '剑荡云心',
  '剑霄飞流',
];

export const defaultTeams: TeamConfig[] = [
  { id: 'team-1', name: '一团', enabled: true, squadCount: 5, squadSize: 6, remark: '', squadNames: [], squadRemarks: [] },
  { id: 'team-2', name: '二团', enabled: true, squadCount: 5, squadSize: 6, remark: '', squadNames: [], squadRemarks: [] },
  { id: 'team-3', name: '三团', enabled: false, squadCount: 5, squadSize: 6, remark: '', squadNames: [], squadRemarks: [] },
  { id: 'team-4', name: '四团', enabled: false, squadCount: 5, squadSize: 6, remark: '', squadNames: [], squadRemarks: [] },
  { id: 'team-5', name: '五团', enabled: false, squadCount: 5, squadSize: 6, remark: '', squadNames: [], squadRemarks: [] },
];

export const defaultSettings: LocalSettings = {
  professions,
  ultimateSkills,
  groupHeroes,
  defaultTeams,
};

export function createId(prefix: string) {
  const random = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}
