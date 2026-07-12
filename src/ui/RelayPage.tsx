import { useMemo, useState } from 'react';
import { parseRelayText, mergeRelayHistory } from '../lib/relay';
import { loadRelayHistory, loadSettings, saveRelayHistory } from '../lib/storage';
import { downloadCsv } from '../lib/exporters';
import type { RelayEntry } from '../lib/types';
import { EmptyState, PageHeader } from './common';

export function RelayPage() {
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<RelayEntry[]>([]);
  const [history, setHistory] = useState(loadRelayHistory);
  const settings = useMemo(loadSettings, []);

  function parse() {
    const result = parseRelayText(text, settings.professions);
    setEntries(result);
    const nextHistory = mergeRelayHistory(history, result);
    setHistory(nextHistory);
    saveRelayHistory(nextHistory);
  }

  return (
    <div className="page">
      <PageHeader
        title="微信接龙"
        description="粘贴微信群接龙内容，自动解析姓名、职业、备注和参加状态。"
        actions={
          <button className="button primary" onClick={parse}>
            解析接龙
          </button>
        }
      />
      <section className="panel">
        <textarea
          className="relay-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="从微信群复制全部接龙内容，粘贴到这里"
        />
      </section>
      <section className="panel">
        <div className="section-title">
          <h2>解析结果</h2>
          <button className="button" disabled={!entries.length} onClick={() => downloadCsv(entries, '微信接龙解析.csv')}>
            导出 CSV
          </button>
        </div>
        {entries.length ? <RelayTable entries={entries} setEntries={setEntries} /> : <EmptyState title="暂无结果" text="粘贴接龙后点击解析。" />}
      </section>
      <section className="panel">
        <h2>历史接龙</h2>
        {history.length ? (
          <div className="list">
            {history.map((entry) => (
              <button className="list-row" key={entry.id} onClick={() => setText(entry.raw)}>
                <span>{entry.playerName}</span>
                <em>{entry.profession || '未识别职业'}</em>
                <b>{entry.attending ? '参加' : '不来'}</b>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="暂无历史" text="解析后会自动保存最近 20 条。" />
        )}
      </section>
    </div>
  );
}

export function RelayTable({
  entries,
  setEntries,
}: {
  entries: RelayEntry[];
  setEntries: (entries: RelayEntry[]) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>参加</th>
            <th>玩家</th>
            <th>职业</th>
            <th>备注</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td>
                <input
                  type="checkbox"
                  checked={entry.attending}
                  onChange={(event) =>
                    setEntries(entries.map((item) => (item.id === entry.id ? { ...item, attending: event.target.checked } : item)))
                  }
                />
              </td>
              <td>
                <input
                  value={entry.playerName}
                  onChange={(event) =>
                    setEntries(entries.map((item) => (item.id === entry.id ? { ...item, playerName: event.target.value } : item)))
                  }
                />
              </td>
              <td>
                <input
                  value={entry.profession}
                  onChange={(event) =>
                    setEntries(entries.map((item) => (item.id === entry.id ? { ...item, profession: event.target.value } : item)))
                  }
                />
              </td>
              <td>
                <input
                  value={entry.remark}
                  onChange={(event) =>
                    setEntries(entries.map((item) => (item.id === entry.id ? { ...item, remark: event.target.value } : item)))
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
