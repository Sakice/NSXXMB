import { createId, defaultTeams } from './defaults';
import type { LineupSlot, RegistrationEntry, RegistrationEvent, RelayEntry, TeamConfig } from './types';

function playerKey(name: string) {
  return name.trim().toLocaleLowerCase();
}

export function createEvent(input: {
  title: string;
  guildName: string;
  remarkPrompt?: string;
  validDays?: number;
  rosterNames?: string[];
  teams?: TeamConfig[];
  lineupTemplate?: LineupSlot[];
  overallRemark?: string;
}) {
  const now = new Date().toISOString();
  return {
    id: createId('event'),
    token: createId('join').replace('join-', ''),
    title: input.title.trim() || '本周帮战排表',
    guildName: input.guildName.trim(),
    status: 'open',
    remarkPrompt: input.remarkPrompt?.trim() ?? '',
    validDays: input.validDays ?? 7,
    rosterNames: input.rosterNames ?? [],
    teams: (input.teams ?? defaultTeams).map((team) => ({ ...team })),
    lineupTemplate: (input.lineupTemplate ?? []).map((slot) => ({ ...slot })),
    overallRemark: input.overallRemark?.trim() ?? '',
    entries: [],
    createdAt: now,
    updatedAt: now,
  } satisfies RegistrationEvent;
}

export function createRegistrationEntry(input: Partial<RegistrationEntry> & { playerName: string }) {
  const now = new Date().toISOString();
  return {
    id: input.id ?? createId('entry'),
    playerName: input.playerName.trim(),
    profession: input.profession?.trim() ?? '',
    secondaryProfession: input.secondaryProfession?.trim() ?? '',
    ultimateSkill: input.ultimateSkill?.trim() ?? '',
    groupHero: input.groupHero?.trim() ?? '',
    micStatus: input.micStatus?.trim() ?? '',
    schools: input.schools?.trim() ?? '',
    remark: input.remark?.trim() ?? '',
    attending: input.attending ?? true,
    teamName: input.teamName ?? '',
    squadIndex: input.squadIndex ?? 0,
    order: input.order ?? Date.now(),
    reviewReason: input.reviewReason,
    professionOptions: input.professionOptions ? [...input.professionOptions] : undefined,
    roleNote: input.roleNote?.trim() ?? '',
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  } satisfies RegistrationEntry;
}

export function createLineupTemplate(event: RegistrationEvent): LineupSlot[] {
  const counters = new Map<string, number>();
  return [...event.entries]
    .filter((entry) => entry.attending !== false && entry.teamName && entry.squadIndex > 0)
    .sort((a, b) => a.teamName.localeCompare(b.teamName, 'zh-CN') || a.squadIndex - b.squadIndex || a.order - b.order)
    .map((entry) => {
      const squadKey = `${entry.teamName}:${entry.squadIndex}`;
      const position = (counters.get(squadKey) ?? 0) + 1;
      counters.set(squadKey, position);
      return {
        id: createId('slot'),
        playerName: entry.playerName,
        profession: entry.profession,
        secondaryProfession: entry.secondaryProfession,
        ultimateSkill: entry.ultimateSkill,
        groupHero: entry.groupHero,
        micStatus: entry.micStatus,
        schools: entry.schools,
        teamName: entry.teamName,
        squadIndex: entry.squadIndex,
        order: position * 100,
      };
    });
}

export function lineupTemplateFromRows(rows: Array<Record<string, unknown>>): LineupSlot[] {
  const counters = new Map<string, number>();
  return rows.flatMap((row) => {
    const playerName = String(row['玩家'] ?? row['玩家名'] ?? row['玩家名字'] ?? row['名字'] ?? row['角色名'] ?? '').trim();
    const teamName = String(row['团队'] ?? row['团'] ?? row['分团'] ?? '').trim();
    const squadText = String(row['小队'] ?? row['队'] ?? row['分队'] ?? '').trim();
    const squadIndex = Number(squadText.match(/\d+/)?.[0] ?? 0);
    if (!playerName || !teamName || squadIndex <= 0) return [];
    const squadKey = `${teamName}:${squadIndex}`;
    const position = (counters.get(squadKey) ?? 0) + 1;
    counters.set(squadKey, position);
    return [{
      id: createId('slot'),
      playerName,
      profession: String(row['职业'] ?? row['流派'] ?? '').trim(),
      secondaryProfession: String(row['二职'] ?? '').trim(),
      ultimateSkill: String(row['绝技'] ?? '').trim(),
      groupHero: String(row['群侠'] ?? '').trim(),
      micStatus: String(row['麦克风'] ?? '').trim(),
      schools: String(row['内功'] ?? '').trim(),
      teamName,
      squadIndex,
      order: position * 100,
    }];
  });
}

export function teamsForLineupTemplate(template: LineupSlot[], fallback: TeamConfig[], onlyTemplateTeams = false) {
  const templateTeamNames = new Set(template.map((slot) => slot.teamName));
  const teams = fallback.map((team) => ({ ...team, enabled: onlyTemplateTeams ? templateTeamNames.has(team.name) : team.enabled }));
  for (const slot of template) {
    const existing = teams.find((team) => team.name === slot.teamName);
    if (existing) {
      existing.enabled = true;
      existing.squadCount = Math.max(existing.squadCount, slot.squadIndex);
    } else {
      teams.push({
        id: createId('team'),
        name: slot.teamName,
        enabled: true,
        squadCount: slot.squadIndex,
        squadSize: 6,
      });
    }
  }
  return teams;
}

export function importEntriesWithTemplate(
  event: RegistrationEvent,
  entries: Array<Partial<RegistrationEntry> & { playerName: string }>,
  knownProfessions: string[],
) {
  const existing = new Set(event.entries.map((entry) => playerKey(entry.playerName)));
  const known = new Set(knownProfessions.map((profession) => profession.trim().toLocaleLowerCase()).filter(Boolean));
  const templateByPlayer = new Map((event.lineupTemplate ?? []).map((slot) => [playerKey(slot.playerName), slot]));
  const occupiedSlots = new Set(
    event.entries
      .filter((entry) => entry.teamName && entry.squadIndex)
      .map((entry) => `${entry.teamName}:${entry.squadIndex}:${entry.order}`),
  );

  const additions = entries.flatMap((input) => {
    const name = input.playerName.trim();
    const key = playerKey(name);
    if (!key || existing.has(key)) return [];
    existing.add(key);
    const profession = input.profession?.trim() ?? '';
    const recognizedProfession = known.has(profession.toLocaleLowerCase());
    const slot = templateByPlayer.get(key);
    const slotKey = slot ? `${slot.teamName}:${slot.squadIndex}:${slot.order}` : '';
    const canRestore = Boolean(slot && recognizedProfession && !occupiedSlots.has(slotKey));
    if (canRestore) occupiedSlots.add(slotKey);
    return [
      createRegistrationEntry({
        ...(slot ?? {}),
        ...input,
        playerName: name,
        profession,
        teamName: canRestore ? slot!.teamName : '',
        squadIndex: canRestore ? slot!.squadIndex : 0,
        order: canRestore ? slot!.order : Date.now(),
        reviewReason: !recognizedProfession
          ? 'unknown-profession'
          : !slot
            ? 'new-player'
            : canRestore
              ? undefined
              : 'slot-conflict',
      }),
    ];
  });
  return touch({ ...event, entries: [...event.entries, ...additions] });
}

export function addEntries(event: RegistrationEvent, entries: Array<Partial<RegistrationEntry> & { playerName: string }>) {
  const existing = new Set(event.entries.map((entry) => playerKey(entry.playerName)));
  const additions = entries
    .filter((entry) => {
      const name = entry.playerName.trim();
      const key = playerKey(name);
      if (!key || existing.has(key)) return false;
      existing.add(key);
      return true;
    })
    .map((entry) => createRegistrationEntry(entry));
  return touch({ ...event, entries: [...event.entries, ...additions] });
}

export function upsertRegistrationEntry(event: RegistrationEvent, input: Partial<RegistrationEntry> & { playerName: string }) {
  const key = playerKey(input.playerName);
  const existing = event.entries.find((entry) => playerKey(entry.playerName) === key);
  if (!existing) return addEntries(event, [input]);
  return updateEntry(event, existing.id, {
    ...input,
    id: existing.id,
    teamName: existing.teamName,
    squadIndex: existing.squadIndex,
    order: existing.order,
    createdAt: existing.createdAt,
  });
}

export function entriesFromRelay(entries: RelayEntry[]) {
  return entries
    .filter((entry) => entry.attending)
    .map((entry) => ({
      playerName: entry.playerName,
      profession: entry.profession,
      remark: entry.remark,
      attending: entry.attending,
    }));
}

export function allocateEntry(
  event: RegistrationEvent,
  entryId: string,
  teamName: string,
  squadIndex: number,
  order = Date.now(),
) {
  const team = event.teams.find((item) => item.name === teamName);
  const squadSize = Math.min(6, team?.squadSize ?? 6);
  const targetCount = event.entries.filter((entry) => entry.id !== entryId && entry.teamName === teamName && entry.squadIndex === squadIndex).length;
  if (teamName && squadIndex > 0 && targetCount >= squadSize) return event;
  return touch({
    ...event,
    entries: event.entries.map((entry) =>
      entry.id === entryId ? { ...entry, teamName, squadIndex, order, reviewReason: undefined, updatedAt: new Date().toISOString() } : entry,
    ),
  });
}

export function allocateEntryToNextAvailable(event: RegistrationEvent, entryId: string) {
  for (const team of event.teams.filter((item) => item.enabled)) {
    const squadSize = Math.min(6, team.squadSize ?? 6);
    for (let squadIndex = 1; squadIndex <= team.squadCount; squadIndex += 1) {
      const count = event.entries.filter(
        (entry) => entry.id !== entryId && entry.teamName === team.name && entry.squadIndex === squadIndex,
      ).length;
      if (count < squadSize) return allocateEntry(event, entryId, team.name, squadIndex);
    }
  }
  return event;
}

export function swapSquads(event: RegistrationEvent, sourceTeam: string, sourceSquad: number, targetTeam: string, targetSquad: number) {
  if (sourceTeam === targetTeam && sourceSquad === targetSquad) return event;
  return touch({
    ...event,
    entries: event.entries.map((entry) => {
      if (entry.teamName === sourceTeam && entry.squadIndex === sourceSquad) return { ...entry, teamName: targetTeam, squadIndex: targetSquad, updatedAt: new Date().toISOString() };
      if (entry.teamName === targetTeam && entry.squadIndex === targetSquad) return { ...entry, teamName: sourceTeam, squadIndex: sourceSquad, updatedAt: new Date().toISOString() };
      return entry;
    }),
    lineupTemplate: (event.lineupTemplate ?? []).map((slot) => {
      if (slot.teamName === sourceTeam && slot.squadIndex === sourceSquad) return { ...slot, teamName: targetTeam, squadIndex: targetSquad };
      if (slot.teamName === targetTeam && slot.squadIndex === targetSquad) return { ...slot, teamName: sourceTeam, squadIndex: sourceSquad };
      return slot;
    }),
  });
}

export function updateTeam(event: RegistrationEvent, teamId: string, patch: Partial<TeamConfig>) {
  const current = event.teams.find((team) => team.id === teamId);
  if (!current) return event;
  const nextName = patch.name?.trim() || current.name;
  const nextSquadCount = Math.max(1, Math.min(5, patch.squadCount ?? current.squadCount));
  return touch({
    ...event,
    teams: event.teams.map((team) => team.id === teamId ? {
      ...team,
      ...patch,
      name: nextName,
      squadCount: nextSquadCount,
      squadSize: Math.min(6, patch.squadSize ?? team.squadSize),
    } : team),
    entries: event.entries.map((entry) => entry.teamName === current.name
      ? { ...entry, teamName: nextName, squadIndex: entry.squadIndex <= nextSquadCount ? entry.squadIndex : 0 }
      : entry),
    lineupTemplate: (event.lineupTemplate ?? []).map((slot) => slot.teamName === current.name
      ? { ...slot, teamName: nextName, squadIndex: slot.squadIndex <= nextSquadCount ? slot.squadIndex : 0 }
      : slot),
  });
}

export function addTeam(event: RegistrationEvent) {
  const index = event.teams.length + 1;
  return touch({
    ...event,
    teams: [...event.teams, {
      id: createId('team'),
      name: `${index}团`,
      enabled: true,
      squadCount: 1,
      squadSize: 6,
      remark: '',
      squadNames: [],
      squadRemarks: [],
    }],
  });
}

export function removeTeam(event: RegistrationEvent, teamId: string) {
  const team = event.teams.find((item) => item.id === teamId);
  if (!team) return event;
  return touch({
    ...event,
    teams: event.teams.filter((item) => item.id !== teamId),
    entries: event.entries.map((entry) => entry.teamName === team.name ? { ...entry, teamName: '', squadIndex: 0, order: Date.now() } : entry),
    lineupTemplate: (event.lineupTemplate ?? []).filter((slot) => slot.teamName !== team.name),
  });
}

export function updateEntry(event: RegistrationEvent, entryId: string, patch: Partial<RegistrationEntry>) {
  return touch({
    ...event,
    entries: event.entries.map((entry) =>
      entry.id === entryId ? { ...entry, ...patch, updatedAt: new Date().toISOString() } : entry,
    ),
  });
}

export function removeEntry(event: RegistrationEvent, entryId: string) {
  return touch({ ...event, entries: event.entries.filter((entry) => entry.id !== entryId) });
}

export function setEventStatus(event: RegistrationEvent, status: RegistrationEvent['status']) {
  return touch({ ...event, status });
}

export function rosterMatched(event: RegistrationEvent) {
  const roster = new Set(event.rosterNames.map(playerKey).filter(Boolean));
  if (!roster.size) return { matched: 0, total: 0 };
  return {
    matched: event.entries.filter((entry) => roster.has(playerKey(entry.playerName))).length,
    total: roster.size,
  };
}

export function touch(event: RegistrationEvent) {
  return { ...event, updatedAt: new Date().toISOString() };
}
