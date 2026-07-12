import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronRight, ChevronUp, GripVertical, ImageDown, Link2, Plus, Search, Trash2, X } from 'lucide-react';
import { addEntries, addTeam, allocateEntry, allocateEntryToNextAvailable, createEvent, createLineupTemplate, entriesFromRelay, importEntriesWithTemplate, lineupTemplateFromRows, removeEntry, removeTeam, swapSquads, teamsForLineupTemplate, updateEntry, updateTeam } from '../lib/registration';
import { cleanRelayPlayerName, cleanRelayRemark, parseRelayText } from '../lib/relay';
import { decodeCsv, parseCsv } from '../lib/csv';
import { canonicalPlayerName, linkPlayerAlias, playerNameSuggestions, professionHistory, resolvePlayerAbbreviation } from '../lib/battleInsights';
import { battleStore, eventStore, loadPlayerIdentities, loadRelayHistory, loadSettings, savePlayerIdentities } from '../lib/storage';
import { downloadDataUrl, elementImageDataUrl } from '../lib/exporters';
import type { BattleRecord, LineupSlot, PlayerIdentity, RegistrationEntry, RegistrationEvent, TeamConfig } from '../lib/types';
import { EmptyState, PageHeader } from './common';

export function RegistrationListPage() {
  const [events, setEvents] = useState<RegistrationEvent[]>([]);
  useEffect(() => {
    void eventStore.list().then((items) => setEvents(items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))));
  }, []);
  async function deleteEvent(event: RegistrationEvent) {
    if (!window.confirm(`确定删除排表“${event.title}”吗？此操作无法撤销。`)) return;
    await eventStore.delete(event.id);
    setEvents((items) => items.filter((item) => item.id !== event.id));
  }
  return (
    <div className="page">
      <PageHeader
        title="报名排表"
        description="粘贴微信接龙名单，结合历史职业和阵容模板完成分团分队。"
        actions={
          <Link className="button primary" to="/registration/create">
            创建排表
          </Link>
        }
      />
      <section className="panel">
        {events.length ? (
          <div className="event-grid">
            {events.map((event) => <article className="event-card" key={event.id}><Link to={`/registration/${event.id}`}><strong>{event.title}</strong><span>{event.guildName || '未填写帮会'}，名单 {event.entries.length} 人</span><em>已分配 {event.entries.filter((entry) => entry.teamName).length} 人</em></Link><button className="event-delete" title="删除历史排表" aria-label={`删除${event.title}`} onClick={() => void deleteEvent(event)}><Trash2 size={16} /></button></article>)}
          </div>
        ) : (
          <EmptyState title="暂无活动" text="创建活动后即可导入接龙、排表和生成本机报名页。" />
        )}
      </section>
    </div>
  );
}

export function RegistrationCreatePage() {
  const navigate = useNavigate();
  const settings = useMemo(loadSettings, []);
  const [title, setTitle] = useState('本周帮战排表');
  const [guildName, setGuildName] = useState('');
  const [lastEvent, setLastEvent] = useState<RegistrationEvent | null>(null);
  const [inheritLineup, setInheritLineup] = useState(true);
  const [uploadedTemplate, setUploadedTemplate] = useState<LineupSlot[] | null>(null);
  const [templateMessage, setTemplateMessage] = useState('');

  useEffect(() => {
    void eventStore.list().then((events) => {
      const previous = events
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .find((item) => createLineupTemplate(item).length > 0);
      setLastEvent(previous ?? null);
    });
  }, []);

  const lastTemplate = useMemo(() => lastEvent ? createLineupTemplate(lastEvent) : [], [lastEvent]);
  const activeTemplate = uploadedTemplate ?? (inheritLineup ? lastTemplate : []);

  async function importOldLineup(file: File) {
    try {
      const template = await readLineupTemplate(file);
      setUploadedTemplate(template);
      setTemplateMessage(template.length ? `已从 ${file.name} 读取 ${template.length} 个阵容位置。` : `未在 ${file.name} 中找到已分配的团队和小队。`);
    } catch (error) {
      setUploadedTemplate([]);
      setTemplateMessage(error instanceof Error ? error.message : '旧排表读取失败。');
    }
  }

  async function submit() {
    const event = createEvent({
      title,
      guildName,
      rosterNames: [],
      teams: activeTemplate.length
        ? teamsForLineupTemplate(
            activeTemplate,
            uploadedTemplate ? settings.defaultTeams : (lastEvent?.teams ?? settings.defaultTeams),
            Boolean(uploadedTemplate),
          )
        : settings.defaultTeams,
      lineupTemplate: activeTemplate,
      overallRemark: activeTemplate.length && inheritLineup && !uploadedTemplate ? lastEvent?.overallRemark : '',
    });
    await eventStore.put(event);
    navigate(`/registration/${event.id}`);
  }

  return (
    <div className="page narrow">
      <PageHeader title="创建排表" description="配置排表名称、帮会、整体备注和上次阵容模板。" />
      <section className="panel template-source">
        <div>
          <h2>初始阵容</h2>
          {uploadedTemplate ? (
            <p>{uploadedTemplate.length ? `使用已导入的旧排表，共 ${uploadedTemplate.length} 个位置。` : '导入文件中没有可用阵容，本次从空白开始。'}</p>
          ) : lastTemplate.length ? (
            <label className="checkbox-field">
              <input type="checkbox" checked={inheritLineup} onChange={(event) => setInheritLineup(event.target.checked)} />
              沿用“{lastEvent?.title}”的 {lastTemplate.length} 个阵容位置
            </label>
          ) : (
            <p>这是首次排表，将从空白开始。也可以导入以前排好的文件。</p>
          )}
          {templateMessage && <span className="section-meta">{templateMessage}</span>}
        </div>
        <label className="button">
          导入旧排表
          <input hidden type="file" accept=".csv,.xlsx,.xls,.json,text/csv,application/json" onChange={(event) => event.target.files?.[0] && void importOldLineup(event.target.files[0])} />
        </label>
      </section>
      <section className="panel form-grid">
        <label>
          活动标题
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label>
          帮会名
          <input value={guildName} onChange={(event) => setGuildName(event.target.value)} />
        </label>
        <button className="button primary" onClick={submit}>
          创建
        </button>
      </section>
    </div>
  );
}

export function RegistrationDetailPage() {
  const { id } = useParams();
  const [event, setEvent] = useState<RegistrationEvent | null>(null);
  const [relayText, setRelayText] = useState('');
  const [manual, setManual] = useState({ playerName: '', profession: '' });
  const settings = useMemo(loadSettings, []);
  const [historyRecords, setHistoryRecords] = useState<BattleRecord[]>([]);
  const [identities, setIdentities] = useState<PlayerIdentity[]>(loadPlayerIdentities);
  const [pageMessage, setPageMessage] = useState('');
  const [rosterSearch, setRosterSearch] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [collapsedTeams, setCollapsedTeams] = useState<Set<string>>(() => new Set());
  const layoutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (id) void eventStore.get(id).then((item) => {
      if (!item) return setEvent(null);
      const normalized = normalizeStoredRelayArtifacts(item);
      setEvent(normalized);
      if (normalized !== item) void eventStore.put(normalized);
    });
  }, [id]);

  useEffect(() => {
    void battleStore.list().then((snapshots) => setHistoryRecords(snapshots.flatMap((snapshot) => snapshot.records)));
  }, []);

  async function persist(next: RegistrationEvent) {
    setEvent(next);
    await eventStore.put(next);
  }

  async function importCsv(file: File) {
    if (!event) return;
    const rows = parseCsv(decodeCsv(await file.arrayBuffer())).rows;
    await persist(
      importEntriesWithTemplate(
        event,
        enrichImportedEntries(rows.map((row) => ({
          playerName: String(row['玩家'] ?? row['玩家名'] ?? row['玩家名字'] ?? row['名字'] ?? row['角色名'] ?? ''),
          profession: String(row['职业'] ?? row['流派'] ?? ''),
          remark: String(row['备注'] ?? ''),
        })), historyRecords, candidateNames),
        settings.professions,
      ),
    );
  }

  if (!event) {
    return (
      <div className="page">
        <EmptyState title="活动不存在" text="请从报名排表列表重新进入。" />
      </div>
    );
  }

  const unassigned = event.entries.filter((entry) => !entry.teamName);
  const rosterQuery = rosterSearch.trim().toLocaleLowerCase();
  const searchableText = (entry: RegistrationEntry) => {
    const canonical = canonicalPlayerName(entry.playerName, identities);
    const identity = identities.find((item) => canonicalPlayerName(item.canonicalName, identities) === canonical);
    return [entry.playerName, entry.profession, ...(identity?.aliases ?? [])].join(' ').toLocaleLowerCase();
  };
  const visibleUnassigned = unassigned.filter((entry) => searchableText(entry).includes(rosterQuery));
  const assignedMatches = rosterQuery ? event.entries.filter((entry) => entry.teamName && searchableText(entry).includes(rosterQuery)) : [];
  const activeTeams = event.teams.filter((team) => team.enabled);
  const relayHistory = loadRelayHistory();
  const candidateNames = [...new Set([
    ...historyRecords.map((record) => record.playerName),
    ...relayHistory.map((entry) => entry.playerName),
    ...event.rosterNames,
    ...identities.flatMap((identity) => [identity.canonicalName, ...identity.aliases]),
  ])];
  const nameSuggestions = playerNameSuggestions(manual.playerName, candidateNames).slice(0, 8);

  return (
    <div className="page wide">
      <div className="page-back-row"><Link className="button" to="/registration"><ArrowLeft size={16} />返回列表</Link><Link className="button" to="/registration/create"><Plus size={16} />新建排表</Link></div>
      <PageHeader title={event.title} description={`${event.guildName || '未填写帮会'}，当前名单 ${event.entries.length} 人`} />
      {pageMessage && <p className="notice">{pageMessage}</p>}
      <section className="panel relay-registration">
        <div className="section-title"><div><h2>微信接龙名单</h2><span className="section-meta">粘贴接龙后自动识别姓名、职业和历史职业；缺失或多职业成员留在待决定区。</span></div></div>
        <textarea className="relay-small" value={relayText} onChange={(event) => setRelayText(event.target.value)} placeholder="粘贴微信群接龙结果" />
        <div className="actions">
          <button className="button primary" onClick={() => {
            const parsed = entriesFromRelay(parseRelayText(relayText));
            const enriched = enrichImportedEntries(parsed, historyRecords, candidateNames);
            void persist(importEntriesWithTemplate(event, enriched, settings.professions));
            setPageMessage(`已解析 ${enriched.length} 名接龙成员。`);
          }}>解析并导入接龙</button>
          <label className="button file-button">导入名单 CSV<input hidden type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && void importCsv(e.target.files[0])} /></label>
        </div>
      </section>
      <section className="panel overall-remark-panel">
        <label>排表整体备注<textarea value={event.overallRemark ?? ''} onChange={(e) => void persist({ ...event, overallRemark: e.target.value, updatedAt: new Date().toISOString() })} placeholder="例如集合时间、打法重点、临时调度说明" /></label>
      </section>
      <section className="registration-layout">
        <div className="panel roster-panel">
          <div className="section-title">
            <div><h2>待决定</h2><span className="section-meta">新成员和职业无法识别的成员会留在这里。</span></div>
            <b>{unassigned.length} 人</b>
          </div>
          <div className="inline-add">
            <input list="player-name-suggestions" placeholder="玩家名或缩写" value={manual.playerName} onChange={(e) => setManual({ ...manual, playerName: e.target.value })} />
            <datalist id="player-name-suggestions">{nameSuggestions.map((name) => <option key={name} value={name} />)}</datalist>
            <select value={manual.profession} onChange={(e) => setManual({ ...manual, profession: e.target.value })}><option value="">选择职业</option>{settings.professions.map((profession) => <option key={profession}>{profession}</option>)}</select>
            <button
              className="button"
              onClick={() => {
                if (!manual.playerName.trim()) return;
                const resolvedName = resolvePlayerAbbreviation(manual.playerName, candidateNames);
                const options = professionHistory(resolvedName, historyRecords);
                void persist(addEntries(event, [{ ...manual, playerName: resolvedName, professionOptions: options }]));
                setManual({ playerName: '', profession: '' });
              }}
            >
              添加
            </button>
          </div>
          <label className="roster-search"><Search size={16} /><input value={rosterSearch} onChange={(e) => setRosterSearch(e.target.value)} placeholder="搜索全部玩家或职业" /><span>{rosterQuery ? visibleUnassigned.length + assignedMatches.length : unassigned.length}/{rosterQuery ? event.entries.length : unassigned.length}</span></label>
          {assignedMatches.length > 0 && <div className="assigned-search-results"><strong>已在阵容中</strong>{assignedMatches.map((entry) => <AssignedPlayerSearchResult key={entry.id} entry={entry} teams={activeTeams} onMove={(teamName, squadIndex) => {
            const currentTeam = event.teams.find((team) => team.name === entry.teamName);
            const currentSquad = currentTeam?.squadNames?.[entry.squadIndex - 1] || `${entry.squadIndex}队`;
            const targetTeam = event.teams.find((team) => team.name === teamName);
            const targetSquad = targetTeam?.squadNames?.[squadIndex - 1] || `${squadIndex}队`;
            if (!window.confirm(`${entry.playerName} 当前在 ${entry.teamName} / ${currentSquad}，确认调整到 ${teamName} / ${targetSquad} 吗？`)) return;
            const next = allocateEntry(event, entry.id, teamName, squadIndex);
            if (next === event) setPageMessage(`${teamName} ${targetSquad} 已满，每队最多 6 人。`);
            else { void persist(next); setPageMessage(`${entry.playerName} 已调整到 ${teamName} / ${targetSquad}。`); }
          }} />)}</div>}
          <EntryList
            entries={visibleUnassigned}
            professions={settings.professions}
            teams={activeTeams}
            identities={identities}
            onChange={(entryId, patch) => void persist(updateEntry(event, entryId, patch))}
            onAssign={(entryId, teamName, squadIndex) => {
              const next = allocateEntry(event, entryId, teamName, squadIndex);
              if (next === event) setPageMessage(`${teamName} ${squadIndex}队已满，每队最多 6 人。`);
              else void persist(next);
            }}
            onQuickAssign={(entryId) => {
              const next = allocateEntryToNextAvailable(event, entryId);
              if (next === event) setPageMessage('当前所有团队和小队均已满，请先增加团队或小队。');
              else void persist(next);
            }}
            onDropEntry={(entryId) => void persist(allocateEntry(event, entryId, '', 0))}
            onRemove={(entryId) => void persist(removeEntry(event, entryId))}
            onLinkAlias={(entry, alias) => {
              const next = linkPlayerAlias(identities, entry.playerName, alias);
              setIdentities(next);
              savePlayerIdentities(next);
              setPageMessage(`已将旧名字“${alias}”关联到“${entry.playerName}”。`);
            }}
          />
        </div>
        <div className="board">
          <div className="board-toolbar actions"><button className="button" onClick={() => void persist(addTeam(event))}><Plus size={16} />添加团队</button><button className="button primary" disabled={previewing} onClick={async () => { if (!layoutRef.current) return; setPreviewing(true); try { setPreviewUrl(await elementImageDataUrl(layoutRef.current)); } finally { setPreviewing(false); } }}><ImageDown size={16} />{previewing ? '生成预览中' : '预览排表图片'}</button></div>
          {event.overallRemark && <div className="layout-overall-note"><strong>整体备注</strong><span>{event.overallRemark}</span></div>}
          {event.teams
            .filter((team) => team.enabled)
            .map((team) => {
              const collapsed = collapsedTeams.has(team.id);
              const assignedCount = event.entries.filter((entry) => entry.teamName === team.name).length;
              return (
              <section className={`panel team-panel ${collapsed ? 'is-collapsed' : ''}`} key={team.id}>
                <button
                  className="icon-button team-collapse-button"
                  onClick={() => setCollapsedTeams((current) => { const next = new Set(current); if (collapsed) next.delete(team.id); else next.add(team.id); return next; })}
                  aria-label={collapsed ? `展开${team.name}` : `折叠${team.name}`}
                  title={collapsed ? '展开团队' : '折叠团队'}
                >
                  {collapsed ? <ChevronDown size={19} /> : <ChevronUp size={19} />}
                </button>
                {collapsed ? <div className="collapsed-team-header"><div><strong>{team.name}</strong><span>{assignedCount} 人 · {team.squadCount} 个小队</span></div></div> : <>
                <div className="team-config-header">
                  <label>团队名称<input value={team.name} onChange={(e) => void persist(updateTeam(event, team.id, { name: e.target.value }))} /></label>
                  <label>团队备注<input value={team.remark ?? ''} onChange={(e) => void persist(updateTeam(event, team.id, { remark: e.target.value }))} placeholder="可选" /></label>
                  <div className="actions">
                    <button className="button" disabled={team.squadCount >= 5} onClick={() => void persist(updateTeam(event, team.id, { squadCount: team.squadCount + 1 }))}>增加小队</button>
                    <button className="button" disabled={team.squadCount <= 1} onClick={() => void persist(updateTeam(event, team.id, { squadCount: team.squadCount - 1 }))}>减少小队</button>
                    <button className="button danger" onClick={() => void persist(removeTeam(event, team.id))}><Trash2 size={15} />删除团队</button>
                  </div>
                </div>
                <div className="squad-grid">
                  {Array.from({ length: team.squadCount }, (_, index) => index + 1).map((squad) => (
                    <Squad
                      key={squad}
                      teamName={team.name}
                      squadIndex={squad}
                      title={team.squadNames?.[squad - 1] || `${squad}队`}
                      remark={team.squadRemarks?.[squad - 1] ?? ''}
                      entries={event.entries
                        .filter((entry) => entry.teamName === team.name && entry.squadIndex === squad)
                        .sort((a, b) => a.order - b.order)}
                      templateSlots={(event.lineupTemplate ?? []).filter((slot) => slot.teamName === team.name && slot.squadIndex === squad)}
                      professions={settings.professions}
                      ultimateSkills={settings.ultimateSkills}
                      groupHeroes={settings.groupHeroes}
                      teams={event.teams.filter((item) => item.enabled)}
                      onRename={(value) => {
                        const names = [...(team.squadNames ?? [])];
                        names[squad - 1] = value;
                        void persist(updateTeam(event, team.id, { squadNames: names }));
                      }}
                      onRemark={(value) => {
                        const remarks = [...(team.squadRemarks ?? [])];
                        remarks[squad - 1] = value;
                        void persist(updateTeam(event, team.id, { squadRemarks: remarks }));
                      }}
                      onDropEntry={(entryId, order) => {
                        const next = allocateEntry(event, entryId, team.name, squad, order);
                        if (next === event) {
                          setPageMessage(`${team.name} ${team.squadNames?.[squad - 1] || `${squad}队`} 已满，每队最多 6 人。`);
                          return;
                        }
                        void persist(next);
                      }}
                      onDropSquad={(sourceTeam, sourceSquad) => void persist(swapSquads(event, sourceTeam, sourceSquad, team.name, squad))}
                      onMove={(entryId, targetTeam, targetSquad) => {
                        const next = allocateEntry(event, entryId, targetTeam, targetSquad);
                        if (next === event) setPageMessage(`${targetTeam} ${targetSquad}队已满。`);
                        else void persist(next);
                      }}
                      onChange={(entryId, patch) => void persist(updateEntry(event, entryId, patch))}
                      onRemove={(entryId) => void persist(removeEntry(event, entryId))}
                    />
                  ))}
                </div>
                </>}
              </section>
            );})}
        </div>
      </section>
      <div className="layout-export-host"><LineupExportSheet event={event} exportRef={layoutRef} /></div>
      {previewUrl && <div className="modal-backdrop lineup-preview" role="dialog" aria-modal="true" aria-label="排表图片预览"><div className="modal preview-modal"><div className="modal-title"><div><h2>排表图片预览</h2><span className="section-meta">确认内容和职业颜色后再保存到本地</span></div><button className="icon-button" onClick={() => setPreviewUrl('')} aria-label="关闭预览"><X size={20} /></button></div><div className="preview-canvas"><img src={previewUrl} alt="排表导出预览" /></div><div className="actions preview-actions"><button className="button" onClick={() => setPreviewUrl('')}>返回修改</button><button className="button primary" onClick={() => downloadDataUrl(previewUrl, `${event.title}-排表.png`)}><ImageDown size={16} />保存图片</button></div></div></div>}
    </div>
  );
}

function LineupExportSheet({ event, exportRef }: { event: RegistrationEvent; exportRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div className="layout-export-sheet" ref={exportRef}>
      <header><h1>{event.title}</h1><p>{event.guildName || '帮战排表'}</p></header>
      {event.teams.filter((team) => team.enabled).map((team) => (
        <section className="export-team" key={team.id}>
          <div className="export-team-title"><h2>{team.name}</h2>{team.remark && <strong>{team.remark}</strong>}</div>
          <div className="export-squad-grid" style={{ gridTemplateColumns: `repeat(${team.squadCount}, minmax(0, 1fr))` }}>
            {Array.from({ length: team.squadCount }, (_, index) => index + 1).map((squadIndex) => {
              const members = event.entries.filter((entry) => entry.teamName === team.name && entry.squadIndex === squadIndex).sort((a, b) => a.order - b.order);
              const hasHealer = members.some((entry) => entry.profession === '素问' || entry.profession === '鸿音');
              return (
                <article className="export-squad" key={squadIndex}>
                  <h3>{team.squadNames?.[squadIndex - 1] || `${squadIndex}队`}</h3>
                  {team.squadRemarks?.[squadIndex - 1] && <p>{team.squadRemarks[squadIndex - 1]}</p>}
                  {members.length > 0 && <div className="export-member-head"><span>成员</span><span>绝技 / 群侠 / 职能</span></div>}
                  {members.map((entry) => {
                    const skills = [shortSkillNames(entry.ultimateSkill), shortSkillNames(entry.groupHero)].filter(Boolean).join('/');
                    const note = entry.roleNote?.trim() ?? '';
                    return <div className="export-member" key={entry.id}><strong style={{ backgroundColor: professionColor(entry.profession) }}>{cleanRelayPlayerName(entry.playerName)}</strong><em>{skills && <span>{skills}</span>}{note && <small>{note}</small>}</em></div>;
                  })}
                  {!members.length && <div className="export-empty">空缺</div>}
                  {members.length > 0 && !hasHealer && <small>缺少治疗职业</small>}
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {event.overallRemark && <footer><strong>整体提醒</strong><p>{event.overallRemark}</p></footer>}
    </div>
  );
}

function EntryList({
  entries,
  professions,
  teams,
  identities,
  onChange,
  onAssign,
  onQuickAssign,
  onDropEntry,
  onRemove,
  onLinkAlias,
}: {
  entries: RegistrationEntry[];
  professions: string[];
  teams: TeamConfig[];
  identities: PlayerIdentity[];
  onChange: (entryId: string, patch: Partial<RegistrationEntry>) => void;
  onAssign: (entryId: string, teamName: string, squadIndex: number) => void;
  onQuickAssign: (entryId: string) => void;
  onDropEntry: (entryId: string) => void;
  onRemove: (entryId: string) => void;
  onLinkAlias: (entry: RegistrationEntry, alias: string) => void;
}) {
  return (
    <div className="entry-list" onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDropEntry(e.dataTransfer.getData('text/plain'))}>
      {entries.map((entry) => (
        <EntryChip key={entry.id} entry={entry} professions={professions} teams={teams} identities={identities} onChange={onChange} onAssign={onAssign} onQuickAssign={onQuickAssign} onRemove={onRemove} onLinkAlias={onLinkAlias} />
      ))}
    </div>
  );
}

function AssignedPlayerSearchResult({ entry, teams, onMove }: { entry: RegistrationEntry; teams: TeamConfig[]; onMove: (teamName: string, squadIndex: number) => void }) {
  const [target, setTarget] = useState('');
  const currentTeam = teams.find((team) => team.name === entry.teamName);
  const currentSquad = currentTeam?.squadNames?.[entry.squadIndex - 1] || `${entry.squadIndex}队`;
  return <article className="assigned-search-result" draggable title="可直接拖动到右侧小队" onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', entry.id); }}><div><strong>{entry.playerName}</strong><span>{entry.profession || '未定职业'}</span><em>{entry.teamName} / {currentSquad} · 可直接拖动</em></div><div><select value={target} onChange={(event) => setTarget(event.target.value)} aria-label={`调整${entry.playerName}的位置`}><option value="">选择新位置</option>{teams.flatMap((team) => Array.from({ length: team.squadCount }, (_, index) => <option key={`${team.id}-${index + 1}`} value={`${team.name}\t${index + 1}`}>{team.name} / {team.squadNames?.[index] || `${index + 1}队`}</option>))}</select><button className="button compact" disabled={!target} onClick={() => { const [teamName, squadIndex] = target.split('\t'); onMove(teamName, Number(squadIndex)); setTarget(''); }}>确认调整</button></div></article>;
}

function Squad({
  teamName,
  squadIndex,
  title,
  remark,
  entries,
  templateSlots,
  professions,
  ultimateSkills,
  groupHeroes,
  teams,
  onRename,
  onRemark,
  onDropEntry,
  onDropSquad,
  onMove,
  onChange,
  onRemove,
}: {
  teamName: string;
  squadIndex: number;
  title: string;
  remark: string;
  entries: RegistrationEntry[];
  templateSlots: LineupSlot[];
  professions: string[];
  ultimateSkills: string[];
  groupHeroes: string[];
  teams: TeamConfig[];
  onRename: (value: string) => void;
  onRemark: (value: string) => void;
  onDropEntry: (entryId: string, order?: number) => void;
  onDropSquad: (sourceTeam: string, sourceSquad: number) => void;
  onMove: (entryId: string, teamName: string, squadIndex: number) => void;
  onChange: (entryId: string, patch: Partial<RegistrationEntry>) => void;
  onRemove: (entryId: string) => void;
}) {
  const slots = [...templateSlots].sort((a, b) => a.order - b.order);
  const slottedEntryIds = new Set<string>();
  const hasHealer = entries.some((entry) => entry.profession === '素问' || entry.profession === '鸿音');
  const squadCapacity = Math.min(6, teams.find((team) => team.name === teamName)?.squadSize ?? 6);
  const availablePlaceholderCount = Math.max(0, squadCapacity - entries.length);
  let renderedPlaceholderCount = 0;
  const [draggingSquad, setDraggingSquad] = useState(false);
  const [squadDropTarget, setSquadDropTarget] = useState(false);
  return (
    <div className={`squad ${draggingSquad ? 'is-dragging-squad' : ''} ${squadDropTarget ? 'is-squad-drop-target' : ''}`} onDragOver={(e) => { e.preventDefault(); if ([...e.dataTransfer.types].includes('application/x-nshxmb-squad')) setSquadDropTarget(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSquadDropTarget(false); }} onDrop={(e) => { setSquadDropTarget(false); const squadData = e.dataTransfer.getData('application/x-nshxmb-squad'); if (squadData) { const [sourceTeam, sourceSquad] = squadData.split('\t'); onDropSquad(sourceTeam, Number(sourceSquad)); } else onDropEntry(e.dataTransfer.getData('text/plain')); }}>
      <div className="squad-config"><div className="squad-title-row"><input value={title} onChange={(event) => onRename(event.target.value)} aria-label="小队名称" /><span className="squad-drag-handle" draggable title="拖动整队交换位置" aria-label={`拖动${teamName}${title}`} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-nshxmb-squad', `${teamName}\t${squadIndex}`); const card = event.currentTarget.closest('.squad') as HTMLElement | null; if (card) event.dataTransfer.setDragImage(card, 24, 24); setTimeout(() => setDraggingSquad(true), 0); }} onDragEnd={() => setDraggingSquad(false)}><GripVertical size={17} /></span></div><input value={remark} onChange={(event) => onRemark(event.target.value)} placeholder="小队备注（可选）" aria-label="小队备注" /></div>
      {entries.length > 0 && !hasHealer && <p className="healer-warning">缺少治疗职业：素问或鸿音</p>}
      {slots.map((slot) => {
        const entry = entries.find((item) => item.order === slot.order && !slottedEntryIds.has(item.id));
        if (entry) slottedEntryIds.add(entry.id);
        const showPlaceholder = !entry && renderedPlaceholderCount < availablePlaceholderCount;
        if (showPlaceholder) renderedPlaceholderCount += 1;
        return entry ? (
          <EntryEditor key={slot.id} entry={entry} professions={professions} ultimateSkills={ultimateSkills} groupHeroes={groupHeroes} teams={teams} onMove={onMove} onChange={onChange} onRemove={onRemove} />
        ) : showPlaceholder ? (
          <div
            className="lineup-slot-empty"
            key={slot.id}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onDropEntry(event.dataTransfer.getData('text/plain'), slot.order);
            }}
          >
            <strong>空缺</strong>
            <span>上次：{slot.playerName}{slot.profession ? ` / ${slot.profession}` : ''}</span>
          </div>
        ) : null;
      })}
      {entries.filter((entry) => !slottedEntryIds.has(entry.id)).map((entry) => (
        <EntryEditor key={entry.id} entry={entry} professions={professions} ultimateSkills={ultimateSkills} groupHeroes={groupHeroes} teams={teams} onMove={onMove} onChange={onChange} onRemove={onRemove} />
      ))}
    </div>
  );
}

function EntryEditor({ entry, professions, ultimateSkills, groupHeroes, teams, onMove, onChange, onRemove }: { entry: RegistrationEntry; professions: string[]; ultimateSkills: string[]; groupHeroes: string[]; teams: TeamConfig[]; onMove: (entryId: string, teamName: string, squadIndex: number) => void; onChange: (entryId: string, patch: Partial<RegistrationEntry>) => void; onRemove: (entryId: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [moveTarget, setMoveTarget] = useState('');
  const detailSummary = [entry.ultimateSkill, entry.groupHero, entry.roleNote].filter(Boolean).join(' · ');
  return (
    <div className={`entry-edit ${expanded ? 'is-expanded' : 'is-collapsed'}`} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', entry.id)}>
      <button className="entry-edit-summary" type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded}>
        <span><strong>{entry.playerName}</strong><em>{entry.profession || '未定职业'}</em></span>
        {detailSummary && <small>{detailSummary}</small>}
        {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
      </button>
      {expanded && <div className="entry-edit-fields">
        {entry.remark && <p className="relay-entry-remark"><span>接龙备注</span>{entry.remark}</p>}
        <select value={entry.profession} onChange={(event) => onChange(entry.id, { profession: event.target.value, reviewReason: undefined })}><option value="">选择职业</option>{professions.map((profession) => <option key={profession}>{profession}</option>)}</select>
        <SkillPicker label="绝技" value={entry.ultimateSkill} options={ultimateSkills} multiple onChange={(value) => onChange(entry.id, { ultimateSkill: value })} />
        <SkillPicker label="群侠" value={entry.groupHero} options={groupHeroes} multiple optional onChange={(value) => onChange(entry.id, { groupHero: value })} />
        <input value={entry.roleNote ?? ''} onChange={(event) => onChange(entry.id, { roleNote: event.target.value })} placeholder="职能备注，例如集火指挥" />
        <div className="entry-move"><select value={moveTarget} onChange={(event) => setMoveTarget(event.target.value)}><option value="">调整到其他位置</option>{teams.flatMap((team) => Array.from({ length: team.squadCount }, (_, index) => <option key={`${team.id}-${index + 1}`} value={`${team.name}\t${index + 1}`}>{team.name} / {team.squadNames?.[index] || `${index + 1}队`}</option>))}</select><button className="button compact" disabled={!moveTarget} onClick={() => { const [targetTeam, targetSquad] = moveTarget.split('\t'); onMove(entry.id, targetTeam, Number(targetSquad)); setMoveTarget(''); }}>调整位置</button></div>
        <button className="entry-remove-button" onClick={() => onRemove(entry.id)}><Trash2 size={14} />删除</button>
      </div>}
    </div>
  );
}

function EntryChip({ entry, professions, teams, identities, onChange, onAssign, onQuickAssign, onRemove, onLinkAlias }: { entry: RegistrationEntry; professions: string[]; teams: TeamConfig[]; identities: PlayerIdentity[]; onChange: (entryId: string, patch: Partial<RegistrationEntry>) => void; onAssign: (entryId: string, teamName: string, squadIndex: number) => void; onQuickAssign: (entryId: string) => void; onRemove: (entryId: string) => void; onLinkAlias: (entry: RegistrationEntry, alias: string) => void }) {
  const [target, setTarget] = useState('');
  const [showAlias, setShowAlias] = useState(false);
  const [alias, setAlias] = useState('');
  const identity = identities.find((item) => canonicalPlayerName(item.canonicalName, identities) === canonicalPlayerName(entry.playerName, identities));
  return (
    <div className="entry-chip" draggable onDoubleClick={() => onQuickAssign(entry.id)} onDragStart={(e) => e.dataTransfer.setData('text/plain', entry.id)} title="双击加入首个空位">
      <span>
        <strong>{entry.playerName}</strong>
        <select value={entry.profession} onChange={(event) => onChange(entry.id, { profession: event.target.value, reviewReason: event.target.value ? undefined : entry.reviewReason })}>
          <option value="">选择职业</option>
          {[...new Set([...(entry.professionOptions ?? []), ...professions])].map((profession) => <option key={profession}>{profession}</option>)}
        </select>
        {entry.remark && <em className="relay-entry-remark"><span>接龙备注</span>{entry.remark}</em>}
        {entry.reviewReason && (
          <small>
            {entry.reviewReason === 'unknown-profession'
              ? '职业待确认'
              : entry.reviewReason === 'slot-conflict'
                ? '原位置已占用'
                : '上次阵容中无此成员'}
          </small>
        )}
        <button type="button" className="entry-alias-toggle" onClick={() => setShowAlias((value) => !value)}><Link2 size={13} />关联旧名字{identity?.aliases.length ? ` (${identity.aliases.length})` : ''}</button>
        {showAlias && <div className="entry-alias-editor"><input value={alias} onChange={(event) => setAlias(event.target.value)} placeholder="输入该玩家的旧名字" /><button className="button compact" disabled={!alias.trim()} onClick={() => { onLinkAlias(entry, alias.trim()); setAlias(''); setShowAlias(false); }}>保存关联</button></div>}
      </span>
      <div className="entry-assign"><select value={target} onChange={(e) => setTarget(e.target.value)} aria-label={`选择${entry.playerName}加入的小队`}><option value="">选择小队</option>{teams.flatMap((team) => Array.from({ length: team.squadCount }, (_, index) => <option key={`${team.id}-${index + 1}`} value={`${team.name}\t${index + 1}`}>{team.name} / {team.squadNames?.[index] || `${index + 1}队`}</option>))}</select><button className="button compact" disabled={!target} onClick={() => { const [teamName, squad] = target.split('\t'); onAssign(entry.id, teamName, Number(squad)); }}>加入</button><button className="icon-button" onClick={() => onRemove(entry.id)} aria-label={`删除${entry.playerName}`}><Trash2 size={15} /></button></div>
    </div>
  );
}

function SkillPicker({ label, value, options, multiple = false, optional = false, onChange }: { label: string; value: string; options: string[]; multiple?: boolean; optional?: boolean; onChange: (value: string) => void }) {
  const values = value.split('/').map((item) => item.trim()).filter(Boolean);
  const displayedValues = values.length ? values : optional ? [] : [''];
  return <div className="skill-picker"><div className="skill-picker-head"><span>{label}</span>{multiple && <button type="button" className="button compact" disabled={values.length >= options.length || values.length >= 4} onClick={() => { const nextOption = options.find((option) => !values.includes(option)); if (nextOption) onChange([...values, nextOption].join('/')); }}><Plus size={13} />添加{label}</button>}</div>{displayedValues.map((item, index) => <div className="skill-picker-row" key={`${index}-${item}`}><select value={item} onChange={(event) => { const next = [...displayedValues]; next[index] = event.target.value; onChange(next.filter(Boolean).join('/')); }}><option value="">选择{label}</option>{[...new Set([item, ...options])].filter(Boolean).map((option) => <option key={option}>{option}</option>)}</select>{multiple && item && <button type="button" className="skill-remove" title={`删除${item}`} aria-label={`删除${label}${item}`} onClick={() => onChange(values.filter((_, valueIndex) => valueIndex !== index).join('/'))}><X size={15} /></button>}</div>)}{multiple && values.length > 1 && <span className="skill-choice-hint">候选：{values.join('/')}</span>}</div>;
}

const professionColors: Record<string, string> = { 铁衣: '#f4b400', 神相: '#4aa8df', 碎梦: '#93c958', 九灵: '#b26bd6', 潮光: '#63bfe8', 素问: '#f18ac0', 鸿音: '#f6e58d', 龙吟: '#f15b3d', 玄机: '#f5df42', 血河: '#df4935', 沧澜: '#4f86e8' };
function professionColor(profession: string) { return professionColors[profession] ?? '#d8e0e8'; }

function shortSkillNames(value: string) {
  return value
    .split('/')
    .map((name) => [...name.trim()].slice(0, 2).join(''))
    .filter(Boolean)
    .join('/');
}

function normalizeStoredRelayArtifacts(event: RegistrationEvent) {
  let changed = false;
  const entries = event.entries.map((entry) => {
    const playerName = cleanRelayPlayerName(entry.playerName);
    const remark = cleanRelayRemark(entry.remark);
    if (playerName === entry.playerName && remark === entry.remark) return entry;
    changed = true;
    return { ...entry, playerName, remark, updatedAt: new Date().toISOString() };
  });
  return changed ? { ...event, entries, updatedAt: new Date().toISOString() } : event;
}

async function readLineupTemplate(file: File): Promise<LineupSlot[]> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'json') {
    const value = JSON.parse(await file.text()) as Partial<RegistrationEvent> & { rows?: Array<Record<string, unknown>> };
    if (value.lineupTemplate?.length) return value.lineupTemplate.map((slot) => ({ ...slot }));
    if (value.entries?.length) return createLineupTemplate(value as RegistrationEvent);
    if (value.rows?.length) return lineupTemplateFromRows(value.rows);
    return [];
  }
  if (extension === 'xlsx' || extension === 'xls') {
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    return sheet ? lineupTemplateFromRows(XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })) : [];
  }
  return lineupTemplateFromRows(parseCsv(decodeCsv(await file.arrayBuffer())).rows);
}

function enrichImportedEntries(
  entries: Array<Partial<RegistrationEntry> & { playerName: string }>,
  historyRecords: BattleRecord[],
  candidates: string[],
) {
  return entries.map((entry) => {
    const originalName = entry.playerName.trim();
    const playerName = resolvePlayerAbbreviation(originalName, candidates);
    const options = professionHistory(playerName, historyRecords);
    const profession = entry.profession?.trim() || (options.length === 1 ? options[0] : '');
    return {
      ...entry,
      playerName,
      profession,
      professionOptions: options,
      remark: playerName !== originalName
        ? [`接龙名：${originalName}`, entry.remark].filter(Boolean).join('；')
        : entry.remark,
    };
  });
}
