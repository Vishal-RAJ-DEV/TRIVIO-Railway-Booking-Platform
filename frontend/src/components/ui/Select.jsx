import { forwardRef, useId } from 'react';

const Select = forwardRef(function Select({ label, error, id, 'aria-describedby': hint, options = [], placeholder, className = '', ...props }, ref) {
  const generated = useId();
  const fieldId = id || generated;
  const description = [hint, error && fieldId + '-error'].filter(Boolean).join(' ');
  return (
    <div className={className}>
      {label && <label htmlFor={fieldId} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>}
      <select id={fieldId} aria-invalid={error ? true : undefined} aria-describedby={description || undefined} ref={ref} className={`input-field ${error ? 'border-red-500' : ''}`} {...props}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      {error && <p id={fieldId + '-error'} role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
});

export default Select;
