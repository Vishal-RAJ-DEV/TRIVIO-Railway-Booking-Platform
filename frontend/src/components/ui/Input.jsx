import { forwardRef, useId } from 'react';

const Input = forwardRef(function Input({ label, error, id, 'aria-describedby': hint, className = '', ...props }, ref) {
  const generated = useId();
  const fieldId = id || generated;
  const description = [hint, error && fieldId + '-error'].filter(Boolean).join(' ');
  return (
    <div className={className}>
      {label && <label htmlFor={fieldId} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>}
      <input id={fieldId} aria-invalid={error ? true : undefined} aria-describedby={description || undefined} ref={ref} className={`input-field ${error ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`} {...props} />
      {error && <p id={fieldId + '-error'} role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
});

export default Input;
