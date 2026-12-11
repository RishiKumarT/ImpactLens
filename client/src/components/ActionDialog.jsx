import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { normalizeApiError } from '../api/http.js';
import { validationDetails } from '../features/forms.js';
import { Button, ErrorState, IconButton } from './ui.jsx';

function DialogField({ prefix, field, values, errors, onChange, pending, initial }) {
  const id = `${prefix}-field-${field.name}`;
  const error = errors[field.name];
  const props = {
    id, name: field.name, value: values[field.name] ?? '', disabled: pending,
    onChange: (event) => onChange(field.name, event.target.value),
    required: field.required, 'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
    'data-initial-focus': initial ? '' : undefined,
  };

  return (
    <div className="form-field">
      <label htmlFor={id}>{field.label} {field.required ? <span className="required" aria-hidden="true">*</span> : <span className="optional">Optional</span>}</label>
      {field.options ? (
        <select {...props}>
          {field.placeholder && <option value="" disabled>{field.placeholder}</option>}
          {field.options.map(({ value, label }) => (
            <option key={value} value={value} disabled={field.disableOption?.(value, values)}>{label}</option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea {...props} maxLength={field.maxLength} placeholder={field.placeholder} rows={3} />
      ) : (
        <input {...props} maxLength={field.maxLength} placeholder={field.placeholder} />
      )}
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

export default function ActionDialog({ title, description, initialValues = {}, fields = [], validate, save,
  onClose, onError, destructive = false, submitLabel, busy = false }) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [pending, setPending] = useState(false);
  const dialogRef = useRef(null);
  const submitting = useRef(false);
  const prefix = useId();

  useEffect(() => {
    const trigger = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector('[data-initial-focus]')?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
      else document.querySelector('main')?.focus();
    };
  }, []);

  function changeField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current || busy) return;
    const nextErrors = validate?.(values) ?? {};
    setErrors(nextErrors);
    setFailure(null);
    const firstField = Object.keys(nextErrors)[0];
    if (firstField) {
      document.getElementById(`${prefix}-field-${firstField}`)?.focus();
      return;
    }

    submitting.current = true;
    setPending(true);
    try {
      await save(values);
    } catch (error) {
      const normalized = normalizeApiError(error);
      setFailure(normalized.message);
      setErrors(validationDetails(normalized.details));
      onError?.(normalized);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby={`${prefix}-title`}
      aria-describedby={description ? `${prefix}-description` : undefined} onCancel={(event) => {
        event.preventDefault();
        if (!submitting.current) onClose();
      }}>
      <form onSubmit={submit} noValidate>
        <header className="dialog-header">
          <div>
            <h2 id={`${prefix}-title`}>{title}</h2>
            {description && <p id={`${prefix}-description`}>{description}</p>}
          </div>
          <IconButton label="Close dialog" icon={X} disabled={pending} onClick={onClose} />
        </header>
        {(fields.length > 0 || failure) && <div className="dialog-body">
          {fields.map((field, index) => (
            <DialogField key={field.name} {...{ prefix, field, values, errors, pending }} onChange={changeField} initial={index === 0} />
          ))}
          {failure && <ErrorState message={failure} />}
          {Object.values(errors).some(Boolean) && <span className="sr-only" role="alert">Review the highlighted fields.</span>}
        </div>}
        <footer className="dialog-footer">
          <Button onClick={onClose} disabled={pending} data-initial-focus={fields.length === 0 ? '' : undefined}>Cancel</Button>
          <Button type="submit" variant={destructive ? 'danger' : 'primary'} pending={pending} disabled={busy}>
            {pending ? (destructive ? 'Deleting…' : 'Saving…') : submitLabel}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
