import type { CreatableChannelType, NamedOption } from '../../../../../src/web/admin/admin-sections.types';
import { Field, Select } from './AdminControls';

const CREATE_VALUE = '__create__';

export function ChannelSelect({
  label,
  hint,
  options,
  value,
  prefix = '#',
  emptyLabel = '— aucun —',
  createType,
  onChange,
  onRequestCreate,
  disabled,
}: {
  label: string;
  hint?: string;
  options: NamedOption[];
  value: string | null;
  prefix?: string;
  emptyLabel?: string;
  createType?: CreatableChannelType;
  onChange: (value: string | null) => void;
  onRequestCreate?: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  disabled?: boolean;
}) {
  const missing = Boolean(value && !options.some((opt) => opt.id === value));
  return (
    <Field label={label} hint={hint}>
      <Select
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CREATE_VALUE && createType && onRequestCreate) {
            onRequestCreate(createType, (createdId) => onChange(createdId));
            return;
          }
          onChange(next || null);
        }}
      >
        <option value="">{emptyLabel}</option>
        {missing && <option value={value ?? ''}>⚠️ introuvable ({value})</option>}
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {prefix}
            {opt.name}
          </option>
        ))}
        {createType && onRequestCreate && (
          <option value={CREATE_VALUE}>{createType === 'forum' ? '➕ Créer un forum…' : '➕ Créer un salon…'}</option>
        )}
      </Select>
    </Field>
  );
}
