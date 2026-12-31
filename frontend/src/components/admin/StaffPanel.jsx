import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/admin.api';
import Button from '../ui/Button';
import Pagination from '../ui/Pagination';
import Badge from '../ui/Badge';
import { formatCurrency, formatDateTime } from '../../utils/format';

export function useRecord(path, params = {}) {
  const [result, setResult] = useState({});
  const [version, setVersion] = useState(0);
  const key = JSON.stringify([path, params, version]);
  useEffect(() => {
    let active = true;
    if (path) adminApi.read(path, params).then(data => {
      if (active) setResult({ data, key });
    }).catch(err => { if (active) setResult({ error: err.message, key }); });
    return () => { active = false; };
  }, [key]);
  return { ...(key === result.key ? result : {}), reload: () => setVersion(v => v + 1) };
}

export function Pending({ record }) {
  return record.error ? <p className="text-red-700" role="alert">{record.error} <button className="underline" onClick={record.reload}>Retry</button></p>
    : <p role="status" className="py-5">Loading records…</p>;
}

const filters = {
  bookings: ['CONFIRMED', 'PAYMENT_PENDING', 'CANCELLED', 'FAILED', 'EXPIRED'],
  payments: ['CAPTURED', 'FAILED', 'REFUND_INITIATED', 'REFUNDED'],
  audit: ['SUCCEEDED', 'DENIED', 'FAILED', 'REVIEW', 'PENDING'],
};

export function Directory({ resource, title, params, children }) {
  const [query, setQuery] = useSearchParams();
  const page = Number(query.get('page')) || 1;
  const filter = resource === 'audit' ? 'outcome' : 'status';
  const search = query.get('search') || '';
  const record = useRecord(resource, { ...params, page, search, [filter]: query.get(filter) || undefined });
  const update = fields => setQuery({ ...Object.fromEntries(query), page: 1, ...fields });
  return <section className="card min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
      <h2 className="text-xl font-bold">{title}</h2>
      {record.data && <span className="text-sm text-gray-600">{record.data.total} records</span>}
    </div>
    <form key={search} className="flex flex-wrap gap-2 mb-5" onSubmit={event => {
      event.preventDefault();
      update({ search: new FormData(event.currentTarget).get('search').trim() });
    }}>
      <input className="input-field flex-1 min-w-40" name="search" type="search" aria-label={'Search ' + title}
        placeholder={resource === 'users' ? 'Name, ID or exact email' : resource === 'audit' ? 'Action, reason or reference' : 'Search by reference'}
        defaultValue={search} maxLength={120} />
      {filters[resource] && <select className="input-field sm:!w-auto" aria-label="Filter status" value={query.get(filter) || ''}
        onChange={e => update({ [filter]: e.target.value })}>
        <option value="">All statuses</option>
        {filters[resource].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
      </select>}
      <Button>Search</Button>
    </form>
    {!record.data ? <Pending record={record} /> : <>
      {!record.data.items.length && <p className="py-6 text-gray-600">No matching records.</p>}
      <div className="divide-y">{record.data.items.map(row =>
        <article key={row.id} className="py-4 text-sm break-words">{children(row, record.reload)}</article>)}</div>
      <Pagination page={record.data.page} totalPages={record.data.totalPages} onPageChange={value => update({ page: value })} />
    </>}
  </section>;
}

export function Action({ label, path, complete, fields, description, note = false }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason').trim();
    if (reason.length < 3) return setError('Please give a more specific reason.');
    setBusy(true);
    try {
      await adminApi.act(path, { ...fields, reason });
      setOpen(false);
      complete();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return open ? <form className="w-full space-y-3 rounded-xl border bg-white p-4" onSubmit={submit}>
    <strong>{label}</strong><p>{description}</p>
    <label className="block">{note ? 'Internal note' : 'Reason for this action'}
      <textarea required minLength={3} maxLength={500} name="reason" className="input-field mt-1" />
    </label>
    <p className="text-xs text-gray-600">Recorded in the audit history. Keep passwords and payment details out of this field.</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <Button loading={busy}>{note ? 'Save note' : 'Confirm ' + label.toLowerCase()}</Button>
    <button type="button" disabled={busy} className="ml-4 underline" onClick={() => setOpen(false)}>Cancel</button>
  </form> : <button className="font-bold underline" onClick={() => { setError(''); setOpen(true); }}>{label}</button>;
}

export function BookingRow({ row }) {
  return <Link to={'/admin/bookings/' + row.id} className="flex flex-wrap items-center justify-between gap-2">
    <div className="min-w-0"><strong>{row.trainNumber} · {row.trainName}</strong>
      <p className="text-gray-600">{row.pnr && 'PNR ' + row.pnr + ' / '}{row.id}</p>
      {row.journey && <p>{row.journey.from.code} → {row.journey.to.code}</p>}
    </div>
    <span>{formatCurrency(row.totalAmount)}</span><Badge status={row.status} />
  </Link>;
}

export function Audit() {
  return <Directory resource="audit" title="Audit history">{row => <>
    <div className="flex flex-wrap gap-3 items-center"><strong>{row.action.replaceAll('_', ' ')}</strong>
      <Badge status={row.outcome} /><span>{row.statusCode || ''}</span>
      <time className="text-gray-600">{formatDateTime(row.createdAt)}</time>
    </div>
    <p className="mt-2">{row.reason || 'No reason supplied'}</p>
    <p className="text-xs text-gray-600 mt-2">Actor · {row.actorId} ({row.role})</p>
    <p className="text-xs text-gray-600">Target · {row.target}</p>
  </>}</Directory>;
}
