import { Pending, useRecord } from './StaffPanel';

export default function Diagnostics() {
  const record = useRecord('diagnostics');
  if (!record.data) return <Pending record={record} />;
  const { routes, circuits, stations, uptime } = record.data;
  const totals = routes.reduce((acc, row) => ({
    requests: acc.requests + row.requests, errors: acc.errors + row.errors, throttled: acc.throttled + row.throttled,
  }), { requests: 0, errors: 0, throttled: 0 });
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p>Gateway activity since restart · {Math.floor(uptime / 60)} minutes online</p>
      <button className="btn-secondary" onClick={record.reload}>Refresh metrics</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {[[totals.requests, 'Requests'], [totals.errors, 'Server errors'], [totals.throttled, 'Rate limited']].map(([value, title]) =>
        <section key={title} className="card"><h2 className="font-bold">{title}</h2>
          <p className="text-3xl font-bold mt-2">{value.toLocaleString('en-IN')}</p></section>)}
    </div>
    <section className="card space-y-3">
      <h2 className="text-lg font-bold">Circuit breakers</h2>
      <p className="text-sm">These reflect proxied requests only. A closed circuit allows traffic and does not verify service health.</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {circuits.map(row => <li key={row.service} className="flex flex-wrap justify-between gap-2 border-b py-2">
          {row.service}<strong className={row.state === 'CLOSED' ? 'text-green-800' : 'text-red-800'}>{row.state.replace('_', ' ')}</strong>
        </li>)}
      </ul>
    </section>
    <section className="card"><h2 className="text-lg font-bold mb-2">Station suggestions</h2>
      <p>{stations.hits} cache hits · {stations.misses} misses · {stations.joined} shared lookups · {stations.failures} cache errors</p>
    </section>
    <section className="card">
      <h2 className="text-lg font-bold mb-3">Traffic by route</h2>
      <div className="overflow-auto" role="region" aria-label="Gateway traffic" tabIndex={0}>
        <table className="w-full text-sm text-right whitespace-nowrap">
          <thead><tr>{['Route', 'Requests', '5xx', '429', 'Mean (ms)', 'Max (ms)'].map(label =>
            <th className="p-2 first:text-left" key={label}>{label}</th>)}</tr></thead>
          <tbody>{[...routes].sort((a, b) => b.errors - a.errors || b.requests - a.requests).map(row =>
            <tr className="border-t" key={row.route}><th className="p-2 text-left">{row.route}</th>
              <td>{row.requests}</td><td>{row.errors}</td><td>{row.throttled}</td><td>{row.averageMs}</td><td>{row.maxMs}</td>
            </tr>)}</tbody>
        </table>
      </div>
    </section>
  </div>;
}
