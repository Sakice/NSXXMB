import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, CircleHelp, Download, ImageDown, Link2, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { battleFieldLabels, calculateKda, createSnapshot, decodeCsv, detectMapping, parseCsv, updateColumnMapping } from '../lib/csv';
import { aggregateRecords, battleCriminals, canonicalPlayerName, linkPlayerAlias, playerRadar, recordsForPlayer } from '../lib/battleInsights';
import { parseBattleFileIdentity, sortBattleHistory } from '../lib/battleFile';
import type { BattleField, BattleRecord, BattleStatsSnapshot, ColumnMapping, PlayerIdentity, SummaryStats } from '../lib/types';
import { battleStore, loadPlayerIdentities, loadSavedMapping, saveMapping, savePlayerIdentities } from '../lib/storage';
import { downloadCsv, downloadElementImage, downloadXlsx } from '../lib/exporters';
import { EmptyState, GuildRecordsBlocks, PageHeader, SimpleBars, SummaryCards } from './common';

const fields = Object.keys(battleFieldLabels) as BattleField[];

export function CsvStatsPage() {
  const [parsed, setParsed] = useState<{ sourceFile: string; rows: Record<string, string>[]; headers: string[]; metadata: ReturnType<typeof parseCsv>['metadata'] } | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [snapshot, setSnapshot] = useState<BattleStatsSnapshot | null>(null);
  const [history, setHistory] = useState<BattleStatsSnapshot[]>([]);
  const [message, setMessage] = useState('');
  const [resultView, setResultView] = useState('__compare__');
  const [showMapping, setShowMapping] = useState(false);
  const [identities, setIdentities] = useState<PlayerIdentity[]>(loadPlayerIdentities);
  const [selectedPlayer, setSelectedPlayer] = useState<BattleRecord | null>(null);
  const [duplicate, setDuplicate] = useState<{
    existing: BattleStatsSnapshot;
    pending: { sourceFile: string; rows: Record<string, string>[]; headers: string[]; metadata: ReturnType<typeof parseCsv>['metadata']; mapping: ColumnMapping; snapshot: BattleStatsSnapshot };
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    void battleStore.list().then((items) => setHistory(sortBattleHistory(items)));
  }, []);

  const sortedRecords = useMemo(() => [...(snapshot?.records ?? [])].sort((a, b) => calculateKda(b) - calculateKda(a) || b.kills - a.kills), [snapshot]);

  async function handleFile(file: File) {
    const text = decodeCsv(await file.arrayBuffer());
    const result = parseCsv(text);
    const nextMapping = detectMapping(result.headers, loadSavedMapping());
    const nextSnapshot = createSnapshot(file.name, nextMapping, result.rows, result.metadata);
    const stored = await battleStore.list();
    const existing = stored.find((item) => (item.battleKey || parseBattleFileIdentity(item.sourceFile).battleKey) === nextSnapshot.battleKey);
    const pending = { sourceFile: file.name, rows: result.rows, headers: result.headers, metadata: result.metadata, mapping: nextMapping, snapshot: nextSnapshot };
    if (existing) {
      setDuplicate({ existing, pending });
      return;
    }
    await applyAnalysis(pending);
  }

  async function handleFiles(files: File[]) {
    const csvFiles = files.filter((file) => file.name.toLowerCase().endsWith('.csv'));
    if (!csvFiles.length) return setMessage('未找到 CSV 文件。');
    let stored = await battleStore.list();
    let saved = 0;
    let skipped = 0;
    let latest: Parameters<typeof applyAnalysis>[0] | null = null;
    for (const file of csvFiles) {
      const result = parseCsv(decodeCsv(await file.arrayBuffer()));
      const nextMapping = detectMapping(result.headers, loadSavedMapping());
      const nextSnapshot = createSnapshot(file.name, nextMapping, result.rows, result.metadata);
      const exists = stored.some((item) => (item.battleKey || parseBattleFileIdentity(item.sourceFile).battleKey) === nextSnapshot.battleKey);
      if (exists) { skipped += 1; continue; }
      latest = { sourceFile: file.name, rows: result.rows, headers: result.headers, metadata: result.metadata, mapping: nextMapping, snapshot: nextSnapshot };
      await persistSnapshot(nextSnapshot);
      stored = [...stored, nextSnapshot];
      saved += 1;
    }
    if (latest) {
      setParsed({ sourceFile: latest.sourceFile, rows: latest.rows, headers: latest.headers, metadata: latest.metadata });
      setMapping(latest.mapping);
      setSnapshot(latest.snapshot);
      setResultView('__compare__');
    }
    setMessage(`批量处理完成：新增 ${saved} 场，跳过已存在 ${skipped} 场。`);
  }

  async function applyAnalysis(pending: { sourceFile: string; rows: Record<string, string>[]; headers: string[]; metadata: ReturnType<typeof parseCsv>['metadata']; mapping: ColumnMapping; snapshot: BattleStatsSnapshot }) {
    setParsed({ sourceFile: pending.sourceFile, rows: pending.rows, headers: pending.headers, metadata: pending.metadata });
    setMapping(pending.mapping);
    setSnapshot(pending.snapshot);
    setResultView('__compare__');
    setShowMapping(false);
    setDuplicate(null);
    await persistSnapshot(pending.snapshot);
    setMessage(`已读取 ${pending.rows.length} 条玩家记录，并自动保存到本地历史。`);
  }

  function acceptDroppedFile(files: FileList) {
    const csvFiles = [...files].filter((item) => item.name.toLowerCase().endsWith('.csv'));
    if (!csvFiles.length) {
      setMessage('未找到 CSV 文件，请拖入扩展名为 .csv 的战报。');
      return;
    }
    void handleFiles(csvFiles);
  }

  function remap(next: ColumnMapping) {
    setMapping(next);
    if (parsed) {
      const nextSnapshot = createSnapshot(parsed.sourceFile, next, parsed.rows, parsed.metadata);
      setSnapshot(nextSnapshot);
      void persistSnapshot(nextSnapshot);
    }
  }

  function remapHeader(header: string, field: BattleField | '') {
    remap(updateColumnMapping(mapping, header, field));
  }

  const exportRows = useMemo(() => sortedRecords.map((record, index) => ({
    排名: index + 1,
    玩家: record.playerName,
    帮会: record.guildSide,
    职业: record.profession,
    击杀: record.kills,
    重伤: record.deaths,
    助攻: record.assists,
    KDA: Number(calculateKda(record).toFixed(2)),
    人伤: record.damage,
    治疗: record.healing,
    承伤: record.takenDamage,
    塔伤: record.buildingDamage,
    破塔: record.towersDestroyed,
    复活: record.revivals,
    焚骨: record.boneBurning,
    场次: snapshot?.sourceFile ?? '',
  })), [snapshot, sortedRecords]);

  async function persistSnapshot(nextSnapshot: BattleStatsSnapshot) {
    saveMapping(nextSnapshot.mapping);
    const stored = await battleStore.list();
    const sameBattle = stored.find((item) => item.id !== nextSnapshot.id && (item.battleKey || parseBattleFileIdentity(item.sourceFile).battleKey) === (nextSnapshot.battleKey || parseBattleFileIdentity(nextSnapshot.sourceFile).battleKey));
    if (sameBattle) await battleStore.delete(sameBattle.id);
    await battleStore.put(nextSnapshot);
    setHistory((items) => sortBattleHistory([nextSnapshot, ...items.filter((item) => item.id !== nextSnapshot.id && item.id !== sameBattle?.id)]));
  }

  async function deleteHistory(item: BattleStatsSnapshot) {
    if (!window.confirm(`确定删除历史记录“${item.sourceFile}”吗？此操作无法撤销。`)) return;
    await battleStore.delete(item.id);
    setHistory((items) => items.filter((entry) => entry.id !== item.id));
    if (snapshot?.id === item.id) {
      setSnapshot(null);
      setParsed(null);
    }
    setMessage('历史记录已删除。');
  }

  return (
    <div
      className={dragging ? 'page file-dragging' : 'page'}
      onDragEnter={(event) => {
        event.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        event.preventDefault();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        acceptDroppedFile(event.dataTransfer.files);
      }}
    >
      {dragging && <div className="drop-overlay"><Upload size={28} /><strong>松开即可分析 CSV</strong></div>}
      {snapshot && <div className="page-back-row"><button className="button" onClick={() => { setSnapshot(null); setParsed(null); setDuplicate(null); setSelectedPlayer(null); setMessage(''); }}><ArrowLeft size={16} />返回上一页</button></div>}
      <PageHeader
        title="帮战统计"
        description="上传逆水寒帮战 CSV，自动生成榜单、帮会汇总和职业分布。"
        actions={
          <label className="button primary">
            <Upload size={16} />上传 CSV
            <input hidden multiple type="file" accept=".csv,text/csv" onChange={(event) => event.target.files && void handleFiles([...event.target.files])} />
          </label>
        }
      />
      {message && <p className="notice">{message}</p>}
      {duplicate && (
        <section className="duplicate-alert">
          <div>
            <strong>该场帮战已经保存</strong>
            <span>帮战 ID：{duplicate.existing.battleId || parseBattleFileIdentity(duplicate.existing.sourceFile).battleId || '无法识别'}，文件：{duplicate.existing.sourceFile}</span>
          </div>
          <div className="actions">
            <button className="button primary" onClick={() => {
              setSnapshot(duplicate.existing);
              setParsed(null);
              setMapping(duplicate.existing.mapping);
              setResultView('__compare__');
              setDuplicate(null);
              setMessage('已跳转到本地保存的场次。');
            }}>查看本场详情</button>
            <button className="button" onClick={() => void applyAnalysis(duplicate.pending)}>仍然重新分析</button>
            <button className="button icon-only" title="关闭提醒" aria-label="关闭提醒" onClick={() => setDuplicate(null)}><X size={16} /></button>
          </div>
        </section>
      )}
      {parsed && (
        <section className="panel mapping-panel">
          <div className="section-title">
            <div><h2>CSV 列对应关系</h2><span className="section-meta">系统已自动识别。只有列名特殊或识别错误时才需要调整。</span></div>
            <div className="actions">
              <button className="button" onClick={() => remap(detectMapping(parsed.headers))}><RotateCcw size={15} />重新自动识别</button>
              <button className="button" aria-expanded={showMapping} onClick={() => setShowMapping((value) => !value)}>
                {showMapping ? <ChevronUp size={15} /> : <ChevronDown size={15} />}{showMapping ? '收起高级设置' : '展开高级设置'}
              </button>
            </div>
          </div>
          {showMapping && <div className="mapping-grid">
            {parsed.headers.map((header) => (
              <label key={header}>
                <span>{header}</span>
                <select value={mapping[header] ?? ''} onChange={(event) => remapHeader(header, event.target.value as BattleField | '')}>
                  <option value="">不使用</option>
                  {fields.map((field) => (
                    <option key={field} value={field}>
                      {battleFieldLabels[field]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>}
        </section>
      )}
      {snapshot ? (
        <>
          <section className="panel">
            <div className="section-title">
              <div>
                <p className="section-kicker">当前场次</p>
                <h2>{snapshot.sourceFile}</h2>
                <span className="section-meta">{snapshot.records.length} 名成员，统计于 {new Date(snapshot.createdAt).toLocaleString('zh-CN')}</span>
              </div>
              <div className="actions">
                <button className="button" onClick={() => downloadCsv(exportRows, `${snapshot.sourceFile}-KDA.csv`)}>
                  <Download size={16} />CSV
                </button>
                <button className="button" onClick={() => downloadXlsx(exportRows, `${snapshot.sourceFile}-KDA.xlsx`)}>
                  <Download size={16} />XLSX
                </button>
              </div>
            </div>
            {snapshot.warnings.map((warning) => (
              <p className="warning" key={warning}>
                {warning}
              </p>
            ))}
          </section>
          <nav className="result-tabs" aria-label="统计结果页面">
            <button className={resultView === '__compare__' ? 'active' : ''} onClick={() => setResultView('__compare__')}>数据对比</button>
            {snapshot.guilds.map((guild) => (
              <button className={resultView === guild.guildSide ? 'active' : ''} key={guild.guildSide} onClick={() => setResultView(guild.guildSide)}>{guild.guildSide}</button>
            ))}
          </nav>
          {resultView === '__compare__' ? (
            <BattleComparison guilds={snapshot.guilds} />
          ) : (
            <GuildDetailView
              records={snapshot.records.filter((record) => (record.guildSide || '帮会未提供') === resultView)}
              summary={snapshot.guilds.find((guild) => guild.guildSide === resultView)}
              onPlayerClick={setSelectedPlayer}
              identities={identities}
            />
          )}
        </>
      ) : (
        <label className="csv-drop-zone">
          <Upload size={28} />
          <strong>拖入 CSV 后开始分析</strong>
          <span>支持游戏原始战报，也可点击此处选择文件。</span>
          <input hidden multiple type="file" accept=".csv,text/csv" onChange={(event) => event.target.files && void handleFiles([...event.target.files])} />
        </label>
      )}
      <section className="panel">
        <h2>本地历史</h2>
        {history.length ? (
          <div className="list">
            {history.map((item) => (
              <div className="history-item" key={item.id}>
                <button className={snapshot?.id === item.id ? 'list-row active' : 'list-row'} onClick={() => { setSnapshot(item); setParsed(null); setMapping(item.mapping); setResultView('__compare__'); }}>
                  <span>{item.sourceFile}</span>
                  <em>{new Date(item.createdAt).toLocaleString('zh-CN')}</em>
                  <b>{item.records.length} 人</b>
                </button>
                <button className="history-delete" title="删除历史记录" aria-label={`删除${item.sourceFile}`} onClick={() => void deleteHistory(item)}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="暂无历史" text="上传并分析 CSV 后会自动出现在这里。" />
        )}
      </section>
      {selectedPlayer && snapshot && (
        <PlayerDetailModal
          record={selectedPlayer}
          snapshot={snapshot}
          snapshots={[snapshot, ...history.filter((item) => item.id !== snapshot.id)]}
          identities={identities}
          onClose={() => setSelectedPlayer(null)}
          onLinkAlias={(alias) => {
            const next = linkPlayerAlias(identities, selectedPlayer.playerName, alias);
            setIdentities(next);
            savePlayerIdentities(next);
          }}
        />
      )}
    </div>
  );
}

function GuildDetailView({ records, summary, onPlayerClick, identities }: { records: BattleRecord[]; summary?: SummaryStats; onPlayerClick: (record: BattleRecord) => void; identities: PlayerIdentity[] }) {
  const [shareLimit, setShareLimit] = useState<15 | 999>(15);
  const shareRef = useRef<HTMLDivElement>(null);
  const displayRecords = useMemo(() => records.map((record) => ({ ...record, playerName: canonicalPlayerName(record.playerName, identities) })), [records, identities]);
  const criminals = battleCriminals(displayRecords);
  const shareRecords = [...displayRecords].sort((a, b) => playerRadar(b, displayRecords).score - playerRadar(a, displayRecords).score).slice(0, shareLimit);
  return (
    <>
      {summary && <section className="panel"><SummaryCards summaries={[summary]} /></section>}
      <CriminalAlert records={criminals} />
      <GuildRankingPanels records={displayRecords} />
      <section className="panel">
        <div className="section-title">
          <div><h2>成员 KDA</h2><span className="section-meta">点击职业或数值表头可切换升序和降序。</span></div>
        </div>
        <GuildRecordsBlocks records={displayRecords} onPlayerClick={onPlayerClick} />
      </section>
      <section className="panel share-panel">
        <div className="section-title">
          <div><h2>榜单图片分享</h2><span className="section-meta">图片只在本机生成并保存。</span></div>
          <div className="actions">
            <div className="segmented"><button className={shareLimit === 15 ? 'active' : ''} onClick={() => setShareLimit(15)}>TOP 15</button><button className={shareLimit === 999 ? 'active' : ''} onClick={() => setShareLimit(999)}>完整榜单</button></div>
            <button className="button primary" onClick={() => shareRef.current && void downloadElementImage(shareRef.current, `${summary?.guildSide || '帮会'}-帮战榜单.png`)}><ImageDown size={16} />保存图片</button>
          </div>
        </div>
        <div className="share-card" ref={shareRef}>
          <header><h2>{summary?.guildSide || '帮会榜单'}</h2><span>综合评分榜，共 {displayRecords.length} 人</span></header>
          {summary && <div className="share-metrics"><b>{summary.kills}<small>击杀</small></b><b>{summary.damage.toLocaleString('zh-CN')}<small>人伤</small></b><b>{summary.healing.toLocaleString('zh-CN')}<small>治疗</small></b><b>{summary.deaths}<small>重伤</small></b></div>}
          <CriminalAlert records={criminals} compact />
          <div className="share-ranking">
            <div className="share-ranking-head"><span>#</span><span>玩家</span><span>职业</span><span>综评</span><span>击杀</span><span>KDA</span></div>
            {shareRecords.map((record, index) => (
              <div className="share-ranking-row" key={record.id}><span>{index + 1}</span><strong>{record.playerName}</strong><span>{record.profession || '职业未提供'}</span><b>{playerRadar(record, displayRecords).score.toFixed(1)}</b><span>{record.kills}</span><span>{calculateKda(record).toFixed(2)}</span></div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function CriminalAlert({ records, compact = false }: { records: BattleRecord[]; compact?: boolean }) {
  const [showFormula, setShowFormula] = useState(false);
  if (!records.length) return null;
  return (
    <section className={compact ? 'criminal-alert compact' : 'criminal-alert'}>
      <strong>战犯提醒 <button className="criminal-help" title="查看判定说明" aria-label="查看战犯判定说明" onClick={() => setShowFormula((value) => !value)}><CircleHelp size={14} /></button></strong>
      <div>{records.map((record, index) => <span key={record.id}>#{index + 1} {record.playerName}：重伤 {record.deaths}，人伤 {record.damage.toLocaleString('zh-CN')}，塔伤 {record.buildingDamage.toLocaleString('zh-CN')}，纯治疗 {Math.max(0, record.healing - record.takenDamage).toLocaleString('zh-CN')}</span>)}</div>
      {showFormula && <p className="criminal-formula">综合参考重伤、人伤、塔伤和纯治疗量；纯治疗量 = 治疗量 - 承伤。素问、鸿音会根据输出、塔伤和治疗方向分别判断，兼顾专项打塔或治疗职责。数据仅供参考，具体情况需结合录屏分析。</p>}
      {!compact && <small className="criminal-disclaimer">数据仅供参考，具体情况需结合录屏分析。</small>}
    </section>
  );
}

export function PlayerDetailModal({
  record,
  snapshot,
  snapshots,
  identities,
  onClose,
  onLinkAlias,
}: {
  record: BattleRecord;
  snapshot: BattleStatsSnapshot;
  snapshots: BattleStatsSnapshot[];
  identities: PlayerIdentity[];
  onClose: () => void;
  onLinkAlias: (alias: string) => void;
}) {
  const [alias, setAlias] = useState('');
  const canonicalName = canonicalPlayerName(record.playerName, identities);
  const guildRecords = snapshot.records.filter((item) => item.guildSide === record.guildSide);
  const professionPeers = guildRecords.filter((item) => item.profession === record.profession);
  const currentRadar = playerRadar(record, guildRecords);
  const matches = recordsForPlayer(snapshots, canonicalName, identities);
  const historyRecords = matches.map((item) => item.record);
  const totals = aggregateRecords(historyRecords);
  const historyRadarValues = currentRadar.values.map((axis) => {
    const values = matches.map(({ snapshot: itemSnapshot, record: itemRecord }) => playerRadar(itemRecord, itemSnapshot.records.filter((item) => item.guildSide === itemRecord.guildSide)).values.find((item) => item.label === axis.label)?.value ?? 0);
    return { label: axis.label, value: values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length) };
  });
  const historyScore = historyRadarValues.reduce((sum, item) => sum + item.value, 0) / historyRadarValues.length;
  const identity = identities.find((item) => canonicalPlayerName(item.canonicalName, identities) === canonicalName);
  const numericKey = (key: keyof Pick<BattleRecord, 'kills' | 'deaths' | 'assists' | 'damage' | 'healing' | 'takenDamage' | 'buildingDamage' | 'towersDestroyed' | 'revivals' | 'boneBurning'>) => key;
  const average = (records: BattleRecord[], key: ReturnType<typeof numericKey>) => records.reduce((sum, item) => sum + item[key], 0) / Math.max(1, records.length);
  const median = (records: BattleRecord[], key: ReturnType<typeof numericKey>) => {
    const values = records.map((item) => item[key]).sort((a, b) => a - b);
    if (!values.length) return 0;
    const middle = Math.floor(values.length / 2);
    return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  };
  const metrics = [
    ['击杀', 'kills'], ['助攻', 'assists'], ['重伤', 'deaths'], ['人伤', 'damage'], ['治疗', 'healing'], ['承伤', 'takenDamage'], ['塔伤', 'buildingDamage'], ['破塔', 'towersDestroyed'], ['复活/清泉', 'revivals'], ['焚骨', 'boneBurning'],
  ].map(([label, key]) => [label, record[key as ReturnType<typeof numericKey>], average(professionPeers, key as ReturnType<typeof numericKey>), median(professionPeers, key as ReturnType<typeof numericKey>)] as const);
  const historicalProfessionPeers = snapshots.flatMap((itemSnapshot) => itemSnapshot.records.filter((item) => item.guildSide === record.guildSide && item.profession === record.profession));
  const historyMetrics = [
    ['击杀', 'kills'], ['重伤', 'deaths'], ['助攻', 'assists'], ['人伤', 'damage'], ['治疗', 'healing'], ['塔伤', 'buildingDamage'],
  ] as const;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="player-modal" role="dialog" aria-modal="true" aria-label={`${canonicalName} 玩家详情`}>
        <header className="player-modal-header">
          <div><h2>{canonicalName}</h2><span>{record.profession || '职业未提供'}，本场综评 {currentRadar.score.toFixed(1)}，历史综合 {historyScore.toFixed(1)}</span></div>
          <button className="button icon-only" aria-label="关闭玩家详情" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="player-score-grid">
          <article><h3>本场能力</h3><RadarChart values={currentRadar.values} /><b>{currentRadar.score.toFixed(1)}</b><span>本场帮战综评</span></article>
          <article><h3>历史综合</h3><RadarChart values={historyRadarValues} /><b>{historyScore.toFixed(1)}</b><span>{matches.length} 场综合评定</span></article>
        </div>
        <div className="player-metric-table">
          <div className="player-metric-head"><b>指标</b><b>该玩家</b><b>本帮同职业均值</b><b>本帮同职业中位数</b></div>
          {metrics.map(([label, value, peerAverage, peerMedian]) => <div key={label}><strong>{label}</strong><span>{Math.round(value).toLocaleString('zh-CN')}</span><span>{Math.round(peerAverage).toLocaleString('zh-CN')}</span><span>{Math.round(peerMedian).toLocaleString('zh-CN')}</span></div>)}
        </div>
        <section className="history-total">
          <h3>历史场均数据 <small>{matches.length} 场</small></h3>
          <div>{historyMetrics.map(([label, key]) => <span key={key}><b>{Math.round(totals[key] / Math.max(1, matches.length)).toLocaleString('zh-CN')}</b><i>本帮同职 {Math.round(average(historicalProfessionPeers, key)).toLocaleString('zh-CN')}</i><small>{label}场均</small></span>)}</div>
        </section>
        <section className="alias-linker">
          <div><h3>玩家改名关联</h3><span>关联后历史数据统一显示为当前名字。{identity?.aliases.length ? ` 已关联：${identity.aliases.join('、')}` : ''}</span></div>
          <div className="actions"><input value={alias} placeholder="输入旧名字" onChange={(event) => setAlias(event.target.value)} /><button className="button" onClick={() => { if (alias.trim()) { onLinkAlias(alias); setAlias(''); } }}><Link2 size={15} />关联旧名字</button></div>
        </section>
      </section>
    </div>
  );
}

function RadarChart({ values }: { values: Array<{ label: string; value: number }> }) {
  const center = 140;
  const radius = 94;
  const point = (index: number, scale: number) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / values.length;
    return [center + Math.cos(angle) * radius * scale, center + Math.sin(angle) * radius * scale] as const;
  };
  const polygon = (scales: number[]) => scales.map((scale, index) => point(index, scale).join(',')).join(' ');
  return (
    <svg className="radar-chart" viewBox="0 0 280 280" role="img" aria-label="玩家能力五边形图">
      {[.25, .5, .75, 1].map((scale) => <polygon className="radar-grid" points={polygon(values.map(() => scale))} key={scale} />)}
      {values.map((item, index) => {
        const [x, y] = point(index, 1);
        const [labelX, labelY] = point(index, 1.18);
        return <g key={item.label}><line className="radar-axis" x1={center} y1={center} x2={x} y2={y} /><text x={labelX} y={labelY}>{item.label}</text></g>;
      })}
      <polygon className="radar-average" points={polygon(values.map(() => .5))} />
      <polygon className="radar-value" points={polygon(values.map((item) => Math.max(0, Math.min(1, item.value / 100))))} />
      {values.map((item, index) => { const [x, y] = point(index, Math.max(0, Math.min(1, item.value / 100))); return <circle cx={x} cy={y} r="3" key={item.label} />; })}
    </svg>
  );
}

function BattleComparison({ guilds }: { guilds: SummaryStats[] }) {
  const [left, right] = guilds;
  if (!left) return <EmptyState title="暂无帮会数据" text="请检查帮会字段映射。" />;
  if (!right) return <section className="panel"><SummaryCards summaries={[left]} /></section>;
  const metrics = [
    { label: '人数', value: (guild: SummaryStats) => guild.playerCount },
    { label: '击杀', value: (guild: SummaryStats) => guild.kills },
    { label: '重伤', value: (guild: SummaryStats) => guild.deaths },
    { label: '助攻', value: (guild: SummaryStats) => guild.assists },
    { label: 'KDA', value: (guild: SummaryStats) => calculateKda(guild), decimals: 2 },
    { label: '人伤', value: (guild: SummaryStats) => guild.damage },
    { label: '治疗', value: (guild: SummaryStats) => guild.healing },
    { label: '承伤', value: (guild: SummaryStats) => guild.takenDamage },
    { label: '塔伤', value: (guild: SummaryStats) => guild.buildingDamage },
    { label: '破塔', value: (guild: SummaryStats) => guild.towersDestroyed },
    { label: '复活/清泉', value: (guild: SummaryStats) => guild.revivals },
    { label: '焚骨', value: (guild: SummaryStats) => guild.boneBurning },
  ];
  const chartGroups = [
    { title: '战斗表现', labels: ['击杀', '重伤', '助攻', 'KDA', '破塔', '复活/清泉', '焚骨'] },
    { title: '人伤与生存', labels: ['人伤', '治疗', '承伤', '塔伤'] },
  ];
  const format = (value: number, decimals = 0) => value.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <section className="panel comparison-view">
      <div className="section-title"><div><h2>双方数据对比</h2><span className="section-meta">差值按左侧帮会减右侧帮会计算。</span></div></div>
      <div className="comparison-legend"><span><i className="left" />{left.guildSide}</span><span><i className="right" />{right.guildSide}</span></div>
      <div className="comparison-charts">
        {chartGroups.map((group) => (
          <section className="comparison-chart-group" key={group.title}>
            <h3>{group.title}</h3>
            <div className="comparison-chart-items">
              {metrics.filter((metric) => group.labels.includes(metric.label)).map((metric) => {
                const leftValue = metric.value(left);
                const rightValue = metric.value(right);
                const max = Math.max(1, leftValue, rightValue);
                return (
                  <div className="comparison-chart-item" key={metric.label}>
                    <strong>{metric.label}</strong>
                    <div className="comparison-series"><span>{format(leftValue, metric.decimals)}</span><i className="left" style={{ width: `${(leftValue / max) * 100}%` }} /></div>
                    <div className="comparison-series"><span>{format(rightValue, metric.decimals)}</span><i className="right" style={{ width: `${(rightValue / max) * 100}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="comparison-table">
        <div className="comparison-row comparison-head"><b>指标</b><b>{left.guildSide}</b><b>{right.guildSide}</b><b>差值</b></div>
        {metrics.map((metric) => {
          const leftValue = metric.value(left);
          const rightValue = metric.value(right);
          const difference = leftValue - rightValue;
          return (
            <div className="comparison-row" key={metric.label}>
              <strong>{metric.label}</strong>
              <span>{format(leftValue, metric.decimals)}</span>
              <span>{format(rightValue, metric.decimals)}</span>
              <em className={difference > 0 ? 'positive' : difference < 0 ? 'negative' : ''}>{difference > 0 ? '+' : ''}{format(difference, metric.decimals)}</em>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function GuildRankingPanels({ records }: { records: BattleRecord[] }) {
  const guilds = useMemo(() => {
    const grouped = new Map<string, BattleRecord[]>();
    for (const record of records) {
      const guild = record.guildSide || '帮会未提供';
      grouped.set(guild, [...(grouped.get(guild) ?? []), record]);
    }
    return [...grouped.entries()];
  }, [records]);

  return (
    <div className="guild-ranking-groups">
      {guilds.map(([guild, guildRecords]) => {
        const professionCounts = new Map<string, number>();
        for (const record of guildRecords) {
          const profession = record.profession || '职业未提供';
          professionCounts.set(profession, (professionCounts.get(profession) ?? 0) + 1);
        }
        const rankings: Array<{ title: string; key: keyof Pick<BattleRecord, 'damage' | 'buildingDamage' | 'deaths' | 'healing'> }> = [
          { title: '人伤排行', key: 'damage' },
          { title: '塔伤排行', key: 'buildingDamage' },
          { title: '重伤排行', key: 'deaths' },
          { title: '治疗排行', key: 'healing' },
        ];
        return (
          <section className="guild-ranking-block" key={guild}>
            <div className="guild-ranking-header"><h2>{guild}</h2><span>{guildRecords.length} 名成员，榜单独立计算</span></div>
            <div className="ranking-grid">
              <div className="ranking-panel">
                <h3>职业分布</h3>
                <SimpleBars
                  data={[...professionCounts.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }))}
                  labelKey="label"
                  valueKey="value"
                />
              </div>
              {rankings.map((ranking) => (
                <div className="ranking-panel" key={ranking.key}>
                  <h3>{ranking.title}</h3>
                  <SimpleBars
                    data={[...guildRecords].sort((a, b) => b[ranking.key] - a[ranking.key]).slice(0, 10).map((record) => ({ label: record.playerName, value: record[ranking.key] }))}
                    labelKey="label"
                    valueKey="value"
                  />
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
