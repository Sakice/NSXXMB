import { describe, expect, it } from 'vitest';
import { parseRelayText } from './relay';

describe('relay parser', () => {
  it('extracts name, profession, and attendance', () => {
    const entries = parseRelayText('1. 玩家甲 碎梦 有麦\n2. 玩家乙 九灵 不来\n3. 玩家甲 碎梦 重复');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ playerName: '玩家甲', profession: '碎梦', attending: true });
    expect(entries[0].remark).toBe('有麦');
    expect(entries[1]).toMatchObject({ playerName: '玩家乙', profession: '九灵', attending: false });
  });

  it('removes inline list numbers and profession separators', () => {
    const entries = parseRelayText('1. 星落 36. 神相\n2. 疲惫老奶 15.90 九灵\n3. 醉扶风-铁衣\n4. 屁屁 46. 玄机 转盘\n5. 星浅 31. 血河 转盘');
    expect(entries).toMatchObject([
      { playerName: '星落', profession: '神相', remark: '' },
      { playerName: '疲惫老奶', profession: '九灵', remark: '' },
      { playerName: '醉扶风', profession: '铁衣', remark: '' },
      { playerName: '屁屁', profession: '玄机', remark: '转盘' },
      { playerName: '星浅', profession: '血河', remark: '转盘' },
    ]);
  });
});
