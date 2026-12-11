import { FolderSearch } from 'lucide-react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import AppShell from './components/AppShell.jsx';
import { EmptyState } from './components/ui.jsx';
import ArchitecturePanel from './features/ArchitecturePanel.jsx';
import ComponentsPanel from './features/ComponentsPanel.jsx';
import DependenciesPanel from './features/DependenciesPanel.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import ProjectWorkspacePage from './pages/ProjectWorkspacePage.jsx';

function NotFound() {
  return <div className="panel"><EmptyState icon={FolderSearch} title="Page not found"
    action={<Link className="button button-primary" to="/projects">Back to projects</Link>}>
    Open Projects to return to your architecture workspaces.
  </EmptyState></div>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/projects" replace />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectWorkspacePage />}>
            <Route index element={<ArchitecturePanel />} />
            <Route path="components" element={<ComponentsPanel />} />
            <Route path="dependencies" element={<DependenciesPanel />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
