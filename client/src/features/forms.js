export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 500;

export const metadataFields = [
  { name: 'name', label: 'Name', placeholder: 'Enter a name', required: true, maxLength: MAX_NAME },
  { name: 'description', label: 'Description', placeholder: 'Add a short description', type: 'textarea', maxLength: MAX_DESCRIPTION },
];

export function validateMetadata({ name, description = '' }) {
  const errors = validateDescription({ description });
  if (!name?.trim()) errors.name = 'Enter a name.';
  else if (name.trim().length > MAX_NAME) errors.name = `Use ${MAX_NAME} characters or fewer.`;
  return errors;
}

function validateDescription({ description = '' }) {
  return description.trim().length > MAX_DESCRIPTION
    ? { description: `Use ${MAX_DESCRIPTION} characters or fewer.` }
    : {};
}

export function validateDependency(values) {
  const { sourceComponentId, targetComponentId } = values;
  const errors = validateDescription(values);
  if (!sourceComponentId) errors.sourceComponentId = 'Choose a source component.';
  if (!targetComponentId) errors.targetComponentId = 'Choose a target component.';
  else if (sourceComponentId === targetComponentId) errors.targetComponentId = 'Choose a different target component.';
  return errors;
}

export function validationDetails(details) {
  const fields = {};
  for (const detail of details) {
    if (typeof detail?.field === 'string' && detail.field.startsWith('body.') && typeof detail.message === 'string') {
      fields[detail.field.slice(5)] = detail.message;
    }
  }
  return fields;
}
