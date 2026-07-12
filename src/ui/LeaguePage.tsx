import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Trash2, Upload } from 'lucide-react';
import { calculateKda, createSnapshot, decodeCsv, detectMapping, parseCsv } from '../lib/csv';
import { parseBattleFileIdentity, sortBattleHistory } from '../lib/battleFile';
import { canonicalPlayerName, linkPlayerAlias } from '../lib/battleInsights';
import { leagueStore, loadPlayerIdentities, loadSavedMapping, savePlayerIdentities } from '../lib/storage';
import type { BattleRecord, BattleStatsSnapshot, PlayerIdentity } from '../lib/types';
import { EmptyState, GuildRecordsBlocks, Metric, PageHeader, SimpleBars } from './common';
import { PlayerDetailModal } from './CsvStatsPage';

export function LeaguePage() {
  const [snapshot, setSnapshot] = useState<BattleStatsSnapshot | null>(null);
  const [ourGuild, setOurGuild] = useState('');
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState<BattleStatsSnapshot[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<BattleRecord | null>(null);
  const [identities, setIdentities] = useState<PlayerIdentity[]>(loadPlayerIdentities);
  const dragDepth = useRef(0);

  useEffect(() => {
    void leagueStore.list().then((items) => setHistory(sortBattleHistory(items)));
  }, []);

  async function handleFile(file: File) {
    const parsed = parseCsv(decodeCsv(await file.arrayBuffer()));
    const snap = createSnapshot(file.name, detectMapping(parsed.headers, loadSavedMapping()), parsed.rows, parsed.metadata);
    const stored = await leagueStore.list();
    const sameBattle = stored.find((item) => (item.battleKey || parseBattleFileIdentity(item.sourceFile).battleKey) === (snap.battleKey || parseBattleFileIdentity(snap.sourceFile).battleKey));
    if (sameBattle) await leagueStore.delete(sameBattle.id);
    await leagueStore.put(snap);
    setSnapshot(snap);
    setOurGuild(snap.guilds[0]?.guildSide ?? '');
    setHistory(sortBattleHistory([snap, ...stored.filter((item) => item.id !== sameBattle?.id)]));
    setMessage(`已读取 ${snap.records.length} 条玩家记录，并自动保存到本地历史。`);
  }

  async function deleteHistory(item: BattleStatsSnapshot) {
    if (!window.confirm(`确定删除历史记录“${item.sourceFile}”吗？此操作无法撤销。`)) return;
    await leagueStore.delete(item.id);
    setHistory((items) => items.filter((entry) => entry.id !== item.id));
    if (snapshot?.id === item.id) setSnapshot(null);
    setMessage('历史记录已删除。');
  }

  async function handleFiles(files: File[]) {
    const csvFiles = files.filter((file) => file.name.toLowerCase().endsWith('.csv'));
    if (!csvFiles.length) return setMessage('未找到 CSV 文件。');
    let stored = await leagueStore.list();
    let saved = 0;
    let skipped = 0;
    let latest: BattleStatsSnapshot | null = null;
    for (const file of csvFiles) {
      const parsed = parseCsv(decodeCsv(await file.arrayBuffer()));
      const snap = createSnapshot(file.name, detectMapping(parsed.headers, loadSavedMapping()), parsed.rows, parsed.metadata);
      const exists = stored.some((item) => (item.battleKey || parseBattleFileIdentity(item.sourceFile).battleKey) === (snap.battleKey || parseBattleFileIdentity(snap.sourceFile).battleKey));
      if (exists) { skipped += 1; continue; }
      await leagueStore.put(snap);
      stored = [...stored, snap];
      latest = snap;
      saved += 1;
    }
    setHistory(sortBattleHistory(stored));
    if (latest) { setSnapshot(latest); setOurGuild(latest.guilds[0]?.guildSide ?? ''); }
    setMessage(`批量处理完成：新增 ${saved} 场，跳过已存在 ${skipped} 场。`);
  }

  function acceptDroppedFile(files: FileList) {
    const file = [...files].find((item) => item.name.toLowerCase().endsWith('.csv'));
    if (!file) {
      setMessage('未找到 CSV 文件，请拖入扩展名为 .csv 的战报。');
      return;
    }
    void handleFiles([...files]);
  }

  const rows = useMemo(() => {
    if (!snapshot) return null;
    const our = snapshot.guilds.find((guild) => guild.guildSide === ourGuild) ?? snapshot.guilds[0];
    const enemy = snapshot.guilds.find((guild) => guild.guildSide !== our?.guildSide);
    return { our, enemy };
  }, [snapshot, ourGuild]);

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
      {dragging && <div className="drop-overlay"><Upload size={28} /><strong>松开即可分析联赛 CSV</strong></div>}
      {snapshot && <div className="page-back-row"><button className="button" onClick={() => { setSnapshot(null); setSelectedPlayer(null); setMessage(''); requestAnimationFrame(() => document.getElementById('league-history')?.scrollIntoView({ behavior: 'smooth' })); }}><ArrowLeft size={16} />返回上一页</button></div>}
      <PageHeader
        title="联赛分析"
        description="导入双帮会 CSV，比较双方击杀、人伤、塔伤和职业构成。"
        actions={
          <label className="button primary">
            <Upload size={16} />上传双方 CSV
            <input hidden multiple type="file" accept=".csv,text/csv" onChange={(event) => event.target.files && void handleFiles([...event.target.files])} />
          </label>
        }
      />
      {message && <p className="notice">{message}</p>}
      {snapshot && rows?.our ? (
        <>
          <section className="panel">
            <div className="section-title">
              <h2>{snapshot.sourceFile}</h2>
              <label className="inline-field">
                我方帮会
                <select value={ourGuild} onChange={(event) => setOurGuild(event.target.value)}>
                  {snapshot.guilds.map((guild) => (
                    <option key={guild.guildSide}>{guild.guildSide}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="compare-grid">
              <CompareCard title="我方" guild={rows.our} />
              {rows.enemy ? <CompareCard title="敌方" guild={rows.enemy} /> : <div className="empty-state">未识别敌方帮会</div>}
            </div>
          </section>
          <section className="two-col">
            <div className="panel">
              <h2>帮会人伤对比</h2>
              <SimpleBars
                data={snapshot.guilds.map((guild) => ({ label: guild.guildSide, value: guild.damage }))}
                labelKey="label"
                valueKey="value"
              />
            </div>
            <div className="panel">
              <h2>职业人数</h2>
              <SimpleBars
                data={snapshot.professions.map((profession) => ({ label: profession.profession, value: profession.count }))}
                labelKey="label"
                valueKey="value"
              />
            </div>
          </section>
          <section className="panel">
            <div className="section-title">
              <div>
                <h2>本场成员 KDA</h2>
                <span className="section-meta">按 KDA 评分排序，双方成员在同一榜单中对照。</span>
              </div>
            </div>
            <GuildRecordsBlocks records={snapshot.records.map((record) => ({ ...record, playerName: canonicalPlayerName(record.playerName, identities) }))} onPlayerClick={setSelectedPlayer} />
          </section>
        </>
      ) : (
        <label className="csv-drop-zone">
          <Upload size={28} />
          <strong>拖入双方 CSV 开始分析</strong>
          <span>支持网易双帮会战报，也可点击此处选择文件。</span>
          <input hidden multiple type="file" accept=".csv,text/csv" onChange={(event) => event.target.files && void handleFiles([...event.target.files])} />
        </label>
      )}
      <section className="panel" id="league-history">
        <h2>本地历史</h2>
        {history.length ? <div className="list">
          {history.map((item) => <div className="history-item" key={item.id}>
            <button className={snapshot?.id === item.id ? 'list-row active' : 'list-row'} onClick={() => { setSnapshot(item); setOurGuild(item.guilds[0]?.guildSide ?? ''); setMessage('已打开本地历史记录。'); }}>
              <span>{item.sourceFile}</span><em>{new Date(item.createdAt).toLocaleString('zh-CN')}</em><b>{item.records.length} 人</b>
            </button>
            <button className="history-delete" title="删除历史记录" aria-label={`删除${item.sourceFile}`} onClick={() => void deleteHistory(item)}><Trash2 size={16} /></button>
          </div>)}
        </div> : <EmptyState title="暂无历史" text="上传并分析 CSV 后会自动出现在这里。" />}
      </section>
      {selectedPlayer && snapshot && <PlayerDetailModal record={selectedPlayer} snapshot={snapshot} snapshots={[snapshot, ...history.filter((item) => item.id !== snapshot.id)]} identities={identities} onClose={() => setSelectedPlayer(null)} onLinkAlias={(alias) => { const next = linkPlayerAlias(identities, selectedPlayer.playerName, alias); setIdentities(next); savePlayerIdentities(next); }} />}
    </div>
  );
}

function CompareCard({ title, guild }: { title: string; guild: NonNullable<BattleStatsSnapshot['guilds'][number]> }) {
  return (
    <article className="compare-card">
      <h3>
        {title} · {guild.guildSide}
      </h3>
      <div className="summary-metrics">
        <Metric label="人数" value={guild.playerCount} />
        <Metric label="击杀" value={guild.kills} />
        <Metric label="重伤" value={guild.deaths} />
        <Metric label="助攻" value={guild.assists} />
        <Metric label="KDA" value={calculateKda(guild).toFixed(2)} />
        <Metric label="人伤" value={guild.damage} />
        <Metric label="治疗" value={guild.healing} />
        <Metric label="承伤" value={guild.takenDamage} />
        <Metric label="塔伤" value={guild.buildingDamage} />
        <Metric label="破塔" value={guild.towersDestroyed} />
        <Metric label="复活/清泉" value={guild.revivals} />
        <Metric label="焚骨" value={guild.boneBurning} />
      </div>
    </article>
  );
}
