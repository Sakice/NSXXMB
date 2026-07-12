import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowRight, BarChart3, FileSpreadsheet, Home, Settings, Swords, UsersRound } from 'lucide-react';
import { CsvStatsPage } from './CsvStatsPage';
import { LeaguePage } from './LeaguePage';
import { RegistrationCreatePage, RegistrationDetailPage, RegistrationListPage } from './RegistrationPages';
import { SettingsPage } from './SettingsPage';

const navItems = [
  { to: '/', label: '首页', icon: Home },
  { to: '/csv-stats', label: '帮战统计', icon: FileSpreadsheet },
  { to: '/league-analysis', label: '联赛分析', icon: BarChart3 },
  { to: '/registration', label: '报名排表', icon: UsersRound },
  { to: '/settings', label: '设置', icon: Settings },
];

export function App() {
  const location = useLocation();
  const joinMode = location.pathname.startsWith('/join/');
  return (
    <div className="app-shell">
      {!joinMode && (
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mark"><Swords size={22} /></span>
            <div>
              <strong>NSHXMB</strong>
              <span>本地帮战工具</span>
            </div>
          </div>
          <nav>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
              return (
                <Link className={active ? 'nav-item active' : 'nav-item'} to={item.to} key={item.to}>
                  <Icon size={18} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <p className="offline-badge">离线模式 <span>数据只留在本机</span></p>
        </aside>
      )}
      <main className={joinMode ? 'join-main' : 'main'}>
        <Routes>
          <Route index element={<HomePage />} />
          <Route path="csv-stats" element={<CsvStatsPage />} />
          <Route path="league-analysis" element={<LeaguePage />} />
          <Route path="wechat-relay" element={<Navigate to="/registration" replace />} />
          <Route path="registration" element={<RegistrationListPage />} />
          <Route path="registration/create" element={<RegistrationCreatePage />} />
          <Route path="registration/:id" element={<RegistrationDetailPage />} />
          <Route path="join/:token" element={<Navigate to="/registration" replace />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function HomePage() {
  return (
    <div className="page">
      <section className="hero">
        <div>
          <p className="eyebrow">本地战务台</p>
          <h1>逆水寒帮战数据工具</h1>
          <p>一处完成战报统计、联赛复盘、成员报名和分队排表。</p>
        </div>
      </section>
      <div className="tool-grid">
        <ToolCard icon={FileSpreadsheet} to="/csv-stats" title="帮战统计" text="上传战报，查看每场成员 KDA、人伤、治疗、承伤和建筑数据。" />
        <ToolCard icon={BarChart3} to="/league-analysis" title="联赛统计" text="识别双方帮会，对照团队指标和成员表现。" />
        <ToolCard icon={UsersRound} to="/registration" title="报名排表" text="创建活动、导入名单，拖拽完成分团分队。" />
        <ToolCard icon={Settings} to="/settings" title="设置" text="维护职业、绝技和群侠列表，管理本地数据备份。" />
      </div>
    </div>
  );
}

function ToolCard({ to, title, text, icon: Icon }: { to: string; title: string; text: string; icon: typeof FileSpreadsheet }) {
  return (
    <Link className="tool-card" to={to}>
      <div className="tool-icon"><Icon size={20} /></div>
      <div><strong>{title}</strong><span>{text}</span></div>
      <ArrowRight className="tool-arrow" size={18} />
    </Link>
  );
}
