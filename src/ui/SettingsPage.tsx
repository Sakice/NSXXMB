import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { defaultSettings } from '../lib/defaults';
import { exportBackup, importBackup, loadSettings, saveSettings } from '../lib/storage';
import { downloadJson } from '../lib/exporters';
import type { LocalBackup, LocalSettings } from '../lib/types';
import { PageHeader } from './common';

export function SettingsPage() {
  const [settings, setSettings] = useState<LocalSettings>(loadSettings);
  const [message, setMessage] = useState('');
  const [backupMode, setBackupMode] = useState<'merge' | 'replace'>('merge');

  function update(next: LocalSettings) {
    setSettings(next);
    saveSettings(next);
    setMessage('设置已保存。');
  }

  async function restore(file: File) {
    const backup = JSON.parse(await file.text()) as LocalBackup;
    await importBackup(backup, backupMode);
    setSettings(loadSettings());
    setMessage(`已${backupMode === 'merge' ? '合并' : '覆盖'}导入备份。`);
  }

  return (
    <div className="page narrow">
      <PageHeader title="本地设置" description="维护报名选项库、默认团队和完整数据备份。" />
      {message && <p className="notice">{message}</p>}
      <section className="panel settings-options-grid">
        <OptionListEditor title="职业列表" items={settings.professions} placeholder="新增职业" onChange={(professions) => update({ ...settings, professions })} />
        <OptionListEditor title="绝技列表" items={settings.ultimateSkills} placeholder="新增绝技" onChange={(ultimateSkills) => update({ ...settings, ultimateSkills })} />
        <OptionListEditor title="群侠列表" items={settings.groupHeroes} placeholder="新增群侠" onChange={(groupHeroes) => update({ ...settings, groupHeroes })} />
        <div className="actions">
          <button className="button" onClick={() => update(defaultSettings)}>
            恢复默认设置
          </button>
        </div>
      </section>
      <section className="panel">
        <div className="section-title">
          <h2>完整备份</h2>
          <button className="button primary" onClick={() => void exportBackup().then((backup) => downloadJson(backup, `NSHXMB-备份-${Date.now()}.json`))}>
            导出全部数据
          </button>
        </div>
        <div className="actions">
          <select value={backupMode} onChange={(e) => setBackupMode(e.target.value as 'merge' | 'replace')}>
            <option value="merge">合并导入</option>
            <option value="replace">覆盖导入</option>
          </select>
          <label className="button">
            导入备份
            <input hidden type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])} />
          </label>
        </div>
      </section>
    </div>
  );
}

function OptionListEditor({ title, items, placeholder, onChange }: { title: string; items: string[]; placeholder: string; onChange: (items: string[]) => void }) {
  const [value, setValue] = useState('');

  function add() {
    const nextValue = value.trim();
    if (!nextValue) return;
    if (!items.some((item) => item.toLocaleLowerCase() === nextValue.toLocaleLowerCase())) onChange([...items, nextValue]);
    setValue('');
  }

  return (
    <section className="option-editor">
      <div className="option-editor-header"><h2>{title}</h2><span>{items.length} 项</span></div>
      <div className="option-add-row">
        <input
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <button className="button icon-only" title={`添加${title}`} aria-label={`添加${title}`} onClick={add}><Plus size={17} /></button>
      </div>
      <div className="option-list">
        {items.map((item) => (
          <span className="option-item" key={item}>
            {item}
            <button title={`删除 ${item}`} aria-label={`删除 ${item}`} onClick={() => onChange(items.filter((value) => value !== item))}><X size={13} /></button>
          </span>
        ))}
      </div>
    </section>
  );
}
