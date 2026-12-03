export default function EmptyState({ title = 'No results found', message, children }) {
  return (
    <div className="empty-state">
      <div className="empty-state-mark" aria-hidden="true">✦</div>
      <h3 className="text-lg font-extrabold text-primary-900">{title}</h3>
      {message && <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-500">{message}</p>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}
