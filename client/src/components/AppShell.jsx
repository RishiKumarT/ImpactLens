import { ChevronRight, FolderKanban, Network, PanelLeft } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { getHealth } from '../api/http.js';
import { useResource } from '../hooks/useResource.js';

export default function AppShell() {
  const { pathname } = useLocation();
  const { data, error, loading, refresh } = useResource(getHealth);
  const connected = !error && data?.status === 'ok' && data.mongodb === 'connected';
  const offline = error?.status === 503 ? 'Database unavailable' : 'API unavailable';
  const healthLabel = loading ? 'Checking connection' : connected ? 'API connected' : offline;
  const projectPath = pathname.startsWith('/projects/');

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">
        <Link className="brand" to="/projects" aria-label="ImpactLens projects">
          <span className="brand-mark"><Network size={19} aria-hidden="true" /></span>
          <span>ImpactLens</span>
        </Link>
        <nav aria-label="Primary" className="primary-nav">
          <span className="nav-caption">Workspace</span>
          <NavLink to="/projects" className="nav-item"><FolderKanban size={17} aria-hidden="true" />Projects</NavLink>
        </nav>
        <div className="sidebar-footer">
          <span className="workspace-name"><PanelLeft size={15} aria-hidden="true" />Local workspace</span>
          <button type="button" className="health" onClick={refresh} disabled={loading} title="Check API connection">
            <span className={`health-dot ${connected ? 'healthy' : loading ? '' : 'unhealthy'}`} aria-hidden="true" />
            <span role="status">{healthLabel}</span>
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <nav aria-label="Breadcrumb" className="breadcrumbs">
            <Link to="/projects">Projects</Link>
            {projectPath && <><ChevronRight size={14} aria-hidden="true" /><span>Architecture workspace</span></>}
          </nav>
        </header>
        <main className="page-content" id="main-content" tabIndex={-1}><Outlet /></main>
      </div>
    </div>
  );
}
