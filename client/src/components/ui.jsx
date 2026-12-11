import { AlertCircle, Check, LoaderCircle } from 'lucide-react';

export function Button({ variant = 'secondary', className = '', type = 'button', children, pending, disabled, ...props }) {
  return (
    <button {...props} type={type} disabled={disabled || pending} className={`button button-${variant} ${className}`}>
      {pending && <LoaderCircle size={16} className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function IconButton({ label, icon: Icon, destructive = false, ...props }) {
  return (
    <Button {...props} variant="ghost" className={`icon-button ${destructive ? 'icon-destructive' : ''}`} aria-label={label} title={label}>
      <Icon size={16} aria-hidden="true" />
    </Button>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={22} aria-hidden="true" /></span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function LoadingState({ label = 'Loading…' }) {
  return <div className="loading-state" role="status"><LoaderCircle className="spinner" size={18} aria-hidden="true" />{label}</div>;
}

export function ErrorState({ message, retry, children }) {
  return (
    <div className="notice notice-error" role="alert">
      <AlertCircle size={17} className="shrink-0" aria-hidden="true" />
      <span>{message}</span>
      {retry && <Button onClick={retry}>Try again</Button>}
      {children}
    </div>
  );
}

export function SuccessNotice({ message }) {
  return message && <div className="notice notice-success" role="status"><Check size={17} aria-hidden="true" />{message}</div>;
}

export function SearchField({ label, value, onChange, icon: Icon }) {
  return (
    <label className="search-field">
      <Icon size={16} aria-hidden="true" />
      <input type="search" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} placeholder={label} />
    </label>
  );
}
