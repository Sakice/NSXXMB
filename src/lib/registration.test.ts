import { describe, expect, it } from 'vitest';
import { addEntries, addTeam, allocateEntry, allocateEntryToNextAvailable, createEvent, createLineupTemplate, importEntriesWithTemplate, lineupTemplateFromRows, removeTeam, rosterMatched, swapSquads, teamsForLineupTemplate, updateTeam, upsertRegistrationEntry } from './registration';
import type { RegistrationEvent } from './types';

describe('registration logic', () => {
  it('creates, deduplicates, allocates, and matches roster', () => {
    const event = createEvent({ title: '测试', guildName: '甲', rosterNames: ['玩家甲'] });
    const withEntries = addEntries(event, [
      { playerName: '玩家甲', profession: '碎梦' },
      { playerName: '玩家甲', profession: '碎梦' },
    ]);
    expect(withEntries.entries).toHaveLength(1);
    const allocated = allocateEntry(withEntries, withEntries.entries[0].id, '一团', 1);
    expect(allocated.entries[0].teamName).toBe('一团');
    expect(rosterMatched(allocated)).toEqual({ matched: 1, total: 1 });
  });

  it('updates repeat registration without losing allocation', () => {
    const event = createEvent({ title: '测试', guildName: '甲' });
    const withEntry = addEntries(event, [{ playerName: '玩家甲', profession: '碎梦' }]);
    const allocated = allocateEntry(withEntry, withEntry.entries[0].id, '一团', 2, 10);
    const updated = upsertRegistrationEntry(allocated, { playerName: ' 玩家甲 ', profession: '素问' });
    expect(updated.entries).toHaveLength(1);
    expect(updated.entries[0]).toMatchObject({ profession: '素问', teamName: '一团', squadIndex: 2, order: 10 });
  });

  it('creates a blank event with the previous lineup as empty slots', () => {
    const previous = createEvent({ title: '上周', guildName: '甲' });
    const withEntries = addEntries(previous, [
      { playerName: '玩家甲', profession: '碎梦' },
      { playerName: '玩家乙', profession: '九灵' },
    ]);
    const allocated = allocateEntry(allocateEntry(withEntries, withEntries.entries[0].id, '一团', 1, 10), withEntries.entries[1].id, '一团', 1, 20);
    const template = createLineupTemplate(allocated);
    const next = createEvent({ title: '本周', guildName: '甲', lineupTemplate: template, teams: allocated.teams });
    expect(next.entries).toHaveLength(0);
    expect(next.lineupTemplate).toHaveLength(2);
    expect(next.lineupTemplate?.map((slot) => slot.playerName)).toEqual(['玩家甲', '玩家乙']);
  });

  it('restores only known players with recognized professions', () => {
    const previous = createEvent({ title: '上周', guildName: '甲' });
    const withEntries = addEntries(previous, [
      { playerName: '玩家甲', profession: '碎梦' },
      { playerName: '玩家乙', profession: '九灵' },
    ]);
    const allocated = allocateEntry(allocateEntry(withEntries, withEntries.entries[0].id, '一团', 1, 10), withEntries.entries[1].id, '一团', 1, 20);
    const event = createEvent({ title: '本周', guildName: '甲', lineupTemplate: createLineupTemplate(allocated) });
    const imported = importEntriesWithTemplate(event, [
      { playerName: '玩家甲', profession: '碎梦' },
      { playerName: '玩家乙', profession: '未知职业' },
      { playerName: '新人', profession: '素问' },
    ], ['碎梦', '九灵', '素问']);
    expect(imported.entries.find((entry) => entry.playerName === '玩家甲')).toMatchObject({ teamName: '一团', squadIndex: 1, order: 100 });
    expect(imported.entries.find((entry) => entry.playerName === '玩家乙')).toMatchObject({ teamName: '', reviewReason: 'unknown-profession' });
    expect(imported.entries.find((entry) => entry.playerName === '新人')).toMatchObject({ teamName: '', reviewReason: 'new-player' });
    const manuallyPlaced = allocateEntry(imported, imported.entries.find((entry) => entry.playerName === '玩家乙')!.id, '一团', 1, 200);
    expect(manuallyPlaced.entries.find((entry) => entry.playerName === '玩家乙')?.reviewReason).toBeUndefined();
  });

  it('builds a template and team config from an old exported layout', () => {
    const template = lineupTemplateFromRows([
      { 玩家: '玩家甲', 职业: '碎梦', 团队: '先锋团', 小队: '2队' },
      { 玩家: '玩家乙', 职业: '九灵', 团队: '先锋团', 小队: '2队' },
      { 玩家: '未分配', 职业: '素问', 团队: '', 小队: '' },
    ]);
    expect(template).toHaveLength(2);
    expect(template.map((slot) => slot.order)).toEqual([100, 200]);
    const teams = teamsForLineupTemplate(template, [], true);
    expect(teams[0]).toMatchObject({ name: '先锋团', enabled: true, squadCount: 2 });
  });

  it('enforces six players per squad and keeps assignments when renaming a team', () => {
    let event: RegistrationEvent = createEvent({ title: '容量', guildName: '甲' });
    event = addEntries(event, Array.from({ length: 7 }, (_, index) => ({ playerName: `玩家${index + 1}`, profession: '碎梦' })));
    for (const entry of event.entries.slice(0, 6)) event = allocateEntry(event, entry.id, '一团', 1);
    const rejected = allocateEntry(event, event.entries[6].id, '一团', 1);
    expect(rejected).toBe(event);
    const renamed = updateTeam(event, 'team-1', { name: '防守团', squadCount: 1 });
    expect(renamed.entries.filter((entry) => entry.teamName === '防守团')).toHaveLength(6);
    const removed = removeTeam(renamed, 'team-1');
    expect(removed.entries.every((entry) => !entry.teamName)).toBe(true);
    expect(addTeam(removed).teams.length).toBe(removed.teams.length + 1);
  });

  it('quick assigns through squads and teams in display order', () => {
    let event: RegistrationEvent = createEvent({ title: '顺延', guildName: '甲' });
    event = addEntries(event, Array.from({ length: 37 }, (_, index) => ({ playerName: `玩家${index + 1}`, profession: '碎梦' })));
    for (const entry of event.entries) event = allocateEntryToNextAvailable(event, entry.id);
    expect(event.entries.slice(0, 6).every((entry) => entry.teamName === '一团' && entry.squadIndex === 1)).toBe(true);
    expect(event.entries[6]).toMatchObject({ teamName: '一团', squadIndex: 2 });
    expect(event.entries[30]).toMatchObject({ teamName: '二团', squadIndex: 1 });
  });

  it('swaps complete squads between teams', () => {
    let event: RegistrationEvent = createEvent({ title: '整队', guildName: '甲' });
    event = addEntries(event, [{ playerName: '甲一' }, { playerName: '乙一' }]);
    event = allocateEntry(event, event.entries[0].id, '一团', 1);
    event = allocateEntry(event, event.entries[1].id, '二团', 2);
    const swapped = swapSquads(event, '一团', 1, '二团', 2);
    expect(swapped.entries[0]).toMatchObject({ teamName: '二团', squadIndex: 2 });
    expect(swapped.entries[1]).toMatchObject({ teamName: '一团', squadIndex: 1 });
  });
});
