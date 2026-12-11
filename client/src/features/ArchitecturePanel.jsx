import { ArrowRight, Network } from 'lucide-react';
import { Link, useOutletContext } from 'react-router';
import { EmptyState } from '../components/ui.jsx';

export default function ArchitecturePanel() {
  const { project } = useOutletContext();
  const hasComponents = project.components.length > 0;

  return (
    <section className="architecture-layout" aria-labelledby="architecture-title">
      <div className="panel architecture-canvas">
        <div className="panel-heading"><div><h2 id="architecture-title">Architecture map</h2><p>Build your architecture from components and directed dependencies.</p></div></div>
        <EmptyState icon={Network} title="Interactive map planned for M07" action={
          <div className="inline-actions">
            <Link className="button button-primary" to="components">{hasComponents ? 'Manage components' : 'Add components'}<ArrowRight size={16} aria-hidden="true" /></Link>
            {hasComponents && <Link className="button button-secondary" to="dependencies">Manage dependencies</Link>}
          </div>
        }>
          Use the management views to add real components and define how they depend on one another.
        </EmptyState>
      </div>
    </section>
  );
}
