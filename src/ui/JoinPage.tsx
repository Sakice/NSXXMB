import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { createRegistrationEntry, upsertRegistrationEntry } from '../lib/registration';
import { eventStore, loadSettings } from '../lib/storage';
import type { RegistrationEvent } from '../lib/types';
import { EmptyState } from './common';

export function JoinPage() {
  const { token } = useParams();
  const settings = useMemo(loadSettings, []);
  const [event, setEvent] = useState<RegistrationEvent | null>(null);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    playerName: '',
    profession: settings.professions[0] ?? '',
    secondaryProfession: '',
    ultimateSkill: '',
    groupHero: '',
    micStatus: '有麦',
    schools: '',
    remark: '',
  });

  useEffect(() => {
    void eventStore.list().then((events) => setEvent(events.find((item) => item.token === token) ?? null));
  }, [token]);

  async function submit() {
    if (!event || !form.playerName.trim()) return;
    const entry = createRegistrationEntry(form);
    const next = upsertRegistrationEntry(event, entry);
    await eventStore.put(next);
    setEvent(next);
    setSaved(true);
  }

  if (!event) {
    return (
      <div className="join-page">
        <EmptyState title="报名活动不存在" text="这个链接只在当前电脑本地有效，请确认活动仍在本机数据中。" />
      </div>
    );
  }
  if (event.status !== 'open') {
    return (
      <div className="join-page">
        <EmptyState title="报名已关闭" text="请联系排表负责人手动添加。" />
        <Link className="button" to={`/registration/${event.id}`}>
          返回活动
        </Link>
      </div>
    );
  }
  return (
    <div className="join-page">
      <section className="join-card">
        <p className="eyebrow">本机报名表</p>
        <h1>{event.title}</h1>
        <p>{event.guildName || '本地活动'}</p>
        <div className="form-grid">
          <label>
            角色名
            <input value={form.playerName} onChange={(e) => setForm({ ...form, playerName: e.target.value })} />
          </label>
          <label>
            职业
            <select value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })}>
              {settings.professions.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            二职
            <input value={form.secondaryProfession} onChange={(e) => setForm({ ...form, secondaryProfession: e.target.value })} />
          </label>
          <label>
            绝技
            <select value={form.ultimateSkill} onChange={(e) => setForm({ ...form, ultimateSkill: e.target.value })}>
              <option value="">未选择</option>
              {settings.ultimateSkills.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            群侠
            <select value={form.groupHero} onChange={(e) => setForm({ ...form, groupHero: e.target.value })}>
              <option value="">未选择</option>
              {settings.groupHeroes.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            麦克风
            <select value={form.micStatus} onChange={(e) => setForm({ ...form, micStatus: e.target.value })}>
              <option>有麦</option>
              <option>无麦</option>
            </select>
          </label>
          <label>
            内功/备注
            <input value={form.schools} onChange={(e) => setForm({ ...form, schools: e.target.value })} />
          </label>
          <label>
            {event.remarkPrompt || '备注'}
            <textarea value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
          </label>
        </div>
        <button className="button primary full" onClick={submit}>
          提交报名
        </button>
        {saved && <p className="notice">已保存到本机活动。</p>}
        <Link className="button full" to={`/registration/${event.id}`}>
          返回排表
        </Link>
      </section>
    </div>
  );
}
