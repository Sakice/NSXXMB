export type BattleField =
  | 'playerName'
  | 'guildSide'
  | 'profession'
  | 'kills'
  | 'seriousInjury'
  | 'assists'
  | 'deaths'
  | 'damage'
  | 'healing'
  | 'takenDamage'
  | 'buildingDamage'
  | 'towersDestroyed'
  | 'revivals'
  | 'boneBurning';

export type ColumnMapping = Record<string, BattleField | ''>;

export interface BattleRecord {
  id: string;
  playerName: string;
  guildSide: string;
  profession: string;
  kills: number;
  seriousInjury: number;
  assists: number;
  deaths: number;
  damage: number;
  healing: number;
  takenDamage: number;
  buildingDamage: number;
  towersDestroyed: number;
  revivals: number;
  boneBurning: number;
  sourceFile: string;
  flags: string[];
}

export interface SummaryStats {
  guildSide: string;
  playerCount: number;
  kills: number;
  seriousInjury: number;
  assists: number;
  deaths: number;
  damage: number;
  healing: number;
  takenDamage: number;
  buildingDamage: number;
  towersDestroyed: number;
  revivals: number;
  boneBurning: number;
}

export interface BattleStatsSnapshot {
  id: string;
  sourceFile: string;
  createdAt: string;
  mapping: ColumnMapping;
  records: BattleRecord[];
  guilds: SummaryStats[];
  professions: Array<{ profession: string; count: number; damage: number; kills: number }>;
  warnings: string[];
  battleKey?: string;
  battleDate?: string;
  battleId?: string;
}

export interface PlayerIdentity {
  id: string;
  canonicalName: string;
  aliases: string[];
  updatedAt: string;
}

export interface RelayEntry {
  id: string;
  playerName: string;
  profession: string;
  remark: string;
  attending: boolean;
  raw: string;
}

export interface RegistrationEntry {
  id: string;
  playerName: string;
  profession: string;
  secondaryProfession: string;
  ultimateSkill: string;
  groupHero: string;
  micStatus: string;
  schools: string;
  remark: string;
  attending: boolean;
  teamName: string;
  squadIndex: number;
  order: number;
  reviewReason?: 'new-player' | 'unknown-profession' | 'slot-conflict';
  professionOptions?: string[];
  roleNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LineupSlot {
  id: string;
  playerName: string;
  profession: string;
  secondaryProfession: string;
  ultimateSkill: string;
  groupHero: string;
  micStatus: string;
  schools: string;
  teamName: string;
  squadIndex: number;
  order: number;
}

export interface TeamConfig {
  id: string;
  name: string;
  enabled: boolean;
  squadCount: number;
  squadSize: number;
  remark?: string;
  squadNames?: string[];
  squadRemarks?: string[];
}

export interface RegistrationEvent {
  id: string;
  token: string;
  title: string;
  guildName: string;
  status: 'open' | 'closed';
  remarkPrompt: string;
  validDays: number;
  rosterNames: string[];
  teams: TeamConfig[];
  lineupTemplate?: LineupSlot[];
  overallRemark?: string;
  entries: RegistrationEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface LocalSettings {
  professions: string[];
  ultimateSkills: string[];
  groupHeroes: string[];
  defaultTeams: TeamConfig[];
}

export interface LocalBackup {
  version: 1;
  exportedAt: string;
  settings: LocalSettings;
  relayHistory: RelayEntry[];
  battleSnapshots: BattleStatsSnapshot[];
  leagueSnapshots?: BattleStatsSnapshot[];
  registrationEvents: RegistrationEvent[];
  playerIdentities?: PlayerIdentity[];
}
