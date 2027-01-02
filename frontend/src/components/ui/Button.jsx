import Spinner from './Spinner';

const variants = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  danger: 'btn-danger',
  accent: 'btn-accent',
};

export default function Button({ children, variant = 'primary', loading, className = '', ...props }) {
  return (
    <button {...props} aria-busy={loading || undefined} className={`${variants[variant]} ${className}`} disabled={loading || props.disabled}>
      {loading && <Spinner size="sm" />}
      {children}
    </button>
  );
}
