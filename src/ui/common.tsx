import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { BattleRecord, SummaryStats } from '../lib/types';
import { calculateKda } from '../lib/csv';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="header-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
}

export function NumberCell({ value }: { value: number }) {
  return <>{Math.round(value).toLocaleString('zh-CN')}</>;
}

export function SummaryCards({ summaries }: { summaries: SummaryStats[] }) {
  return (
    <div className="summary-grid">
      {summaries.map((summary) => (
        <article className="summary-card" key={summary.guildSide}>
          <strong>{summary.guildSide}</strong>
          <span>{summary.playerCount} 人</span>
          <div className="summary-metrics">
            <Metric label="击杀" value={summary.kills} />
            <Metric label="KDA" value={calculateKda(summary).toFixed(2)} />
            <Metric label="重伤" value={summary.deaths} />
            <Metric label="助攻" value={summary.assists} />
            <Metric label="人伤" value={summary.damage} />
            <Metric label="治疗" value={summary.healing} />
            <Metric label="塔伤" value={summary.buildingDamage} />
            <Metric label="破塔" value={summary.towersDestroyed} />
            <Metric label="复活/清泉" value={summary.revivals} />
            <Metric label="焚骨" value={summary.boneBurning} />
          </div>
        </article>
      ))}
    </div>
  );
}

export function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <span>
      <em>{label}</em>
      <b>{typeof value === 'number' ? Math.round(value).toLocaleString('zh-CN') : value}</b>
    </span>
  );
}

type RecordSortKey = Exclude<keyof BattleRecord, 'id' | 'playerName' | 'guildSide' | 'sourceFile' | 'flags'> | 'kda';

const sortableColumns: Array<{ key: RecordSortKey; label: string }> = [
  { key: 'profession', label: '职业' },
  { key: 'kills', label: '击杀' },
  { key: 'deaths', label: '重伤' },
  { key: 'assists', label: '助攻' },
  { key: 'kda', label: 'KDA' },
  { key: 'damage', label: '人伤' },
  { key: 'healing', label: '治疗' },
  { key: 'takenDamage', label: '承伤' },
  { key: 'buildingDamage', label: '塔伤' },
  { key: 'towersDestroyed', label: '破塔' },
  { key: 'revivals', label: '复活/清泉' },
  { key: 'boneBurning', label: '焚骨' },
];

export function GuildRecordsBlocks({ records, onPlayerClick }: { records: BattleRecord[]; onPlayerClick?: (record: BattleRecord) => void }) {
  const guilds = useMemo(() => {
    const grouped = new Map<string, BattleRecord[]>();
    for (const record of records) {
      const guild = record.guildSide || '帮会未提供';
      grouped.set(guild, [...(grouped.get(guild) ?? []), record]);
    }
    return [...grouped.entries()];
  }, [records]);
  return (
    <div className="guild-records-grid">
      {guilds.map(([guild, guildRecords]) => (
        <section className="guild-record-block" key={guild}>
          <div className="guild-record-header">
            <div><h3>{guild}</h3><span>{guildRecords.length} 名成员</span></div>
            <b>独立排序</b>
          </div>
          <RecordsTable records={guildRecords} onPlayerClick={onPlayerClick} />
        </section>
      ))}
    </div>
  );
}

export function RecordsTable({ records, onPlayerClick }: { records: BattleRecord[]; onPlayerClick?: (record: BattleRecord) => void }) {
  const [sort, setSort] = useState<{ key: RecordSortKey; direction: 'asc' | 'desc' }>({ key: 'kda', direction: 'desc' });
  const sortedRecords = useMemo(() => [...records].sort((a, b) => {
    const aValue = sort.key === 'kda' ? calculateKda(a) : a[sort.key];
    const bValue = sort.key === 'kda' ? calculateKda(b) : b[sort.key];
    const comparison = typeof aValue === 'string'
      ? aValue.localeCompare(String(bValue), 'zh-CN')
      : Number(aValue) - Number(bValue);
    return (sort.direction === 'asc' ? comparison : -comparison) || a.playerName.localeCompare(b.playerName, 'zh-CN');
  }), [records, sort]);

  function toggleSort(key: RecordSortKey) {
    setSort((current) => current.key === key
      ? { key, direction: current.direction === 'desc' ? 'asc' : 'desc' }
      : { key, direction: 'desc' });
  }

  function sortableHeader(key: RecordSortKey, label: string) {
    const active = sort.key === key;
    const Icon = active ? (sort.direction === 'desc' ? ArrowDown : ArrowUp) : ChevronsUpDown;
    return (
      <th key={key} aria-sort={active ? (sort.direction === 'desc' ? 'descending' : 'ascending') : 'none'}>
        <button className={active ? 'sort-header active' : 'sort-header'} onClick={() => toggleSort(key)}>
          {label}<Icon size={13} />
        </button>
      </th>
    );
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th className="rank-column">排名</th>
            <th>玩家</th>
            {sortableColumns.map((column) => sortableHeader(column.key, column.label))}
          </tr>
        </thead>
        <tbody>
          {sortedRecords.slice(0, 300).map((record, index) => (
            <tr
              className={onPlayerClick ? 'clickable-row' : ''}
              key={record.id}
              tabIndex={onPlayerClick ? 0 : undefined}
              onClick={() => onPlayerClick?.(record)}
              onKeyDown={(event) => {
                if (onPlayerClick && (event.key === 'Enter' || event.key === ' ')) onPlayerClick(record);
              }}
            >
              <td className="rank-cell">{index + 1}</td>
              <td className="player-cell"><strong>{record.playerName}</strong></td>
              <td>{record.profession || '-'}</td>
              <td className="kills-cell"><NumberCell value={record.kills} /></td>
              <td className="deaths-cell"><NumberCell value={record.deaths} /></td>
              <td className="assists-cell"><NumberCell value={record.assists} /></td>
              <td><KdaScore value={calculateKda(record)} /></td>
              <td>
                <NumberCell value={record.damage} />
              </td>
              <td>
                <NumberCell value={record.healing} />
              </td>
              <td>
                <NumberCell value={record.takenDamage} />
              </td>
              <td>
                <NumberCell value={record.buildingDamage} />
              </td>
              <td>
                <NumberCell value={record.towersDestroyed} />
              </td>
              <td>
                <NumberCell value={record.revivals} />
              </td>
              <td>
                <NumberCell value={record.boneBurning} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function KdaScore({ value }: { value: number }) {
  const level = value >= 5 ? 'high' : value >= 2.5 ? 'mid' : 'low';
  return <span className={`kda-score ${level}`}>{value.toFixed(2)}</span>;
}

export function SimpleBars({
  data,
  labelKey,
  valueKey,
}: {
  data: Array<Record<string, string | number>>;
  labelKey: string;
  valueKey: string;
}) {
  const max = Math.max(1, ...data.map((item) => Number(item[valueKey]) || 0));
  return (
    <div className="bars">
      {data.slice(0, 12).map((item) => {
        const value = Number(item[valueKey]) || 0;
        return (
          <div className="bar-row" key={String(item[labelKey])}>
            <span>{item[labelKey]}</span>
            <div>
              <i style={{ width: `${Math.max(2, (value / max) * 100)}%` }} />
            </div>
            <b>{Math.round(value).toLocaleString('zh-CN')}</b>
          </div>
        );
      })}
    </div>
  );
}
