import { describe, expect, it } from 'vitest';
import { sortBattleHistory } from './battleFile';

describe('battle history ordering', () => {
  it('sorts recognized battle files by battle date and time descending', () => {
    const items = [
      { sourceFile: '20260710_195431_甲_乙.csv', createdAt: '2026-07-11T10:00:00.000Z' },
      { sourceFile: '20260710_19563_甲_丙.csv', createdAt: '2026-07-11T08:00:00.000Z' },
      { sourceFile: '20260710_181559_甲_丁.csv', createdAt: '2026-07-11T12:00:00.000Z' },
    ];
    expect(sortBattleHistory(items).map((item) => item.sourceFile)).toEqual([
      '20260710_19563_甲_丙.csv',
      '20260710_195431_甲_乙.csv',
      '20260710_181559_甲_丁.csv',
    ]);
  });

  it('falls back to saved time for unrecognized file names', () => {
    const items = [
      { sourceFile: '旧战报.csv', createdAt: '2026-07-10T08:00:00.000Z' },
      { sourceFile: '新战报.csv', createdAt: '2026-07-11T08:00:00.000Z' },
    ];
    expect(sortBattleHistory(items)[0].sourceFile).toBe('新战报.csv');
  });
});
