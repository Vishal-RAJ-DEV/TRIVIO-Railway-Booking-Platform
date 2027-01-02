import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';
import client from '../api/client';
import { adminApi } from '../api/admin.api';
import { formatDateTime } from '../utils/format';

const questions = [
  ['Booking', 'Where do I find my ticket or PNR?', 'Open My Bookings and select a confirmed trip. Choose View ticket, then Print or save PDF. Your ten-digit TRIVIO reference is on the ticket.', '/bookings', 'My Bookings'],
  ['Booking', 'Can I change my train or cancel one passenger?', 'Before boarding, open the confirmed booking and choose Change this trip. For a different departure, confirm the new booking first and enter its PNR on the original. Both bookings remain active until you cancel the original.', '/bookings', 'Manage a booking'],
  ['Payment', 'What if I paid but my ticket is still pending?', 'Open the booking and refresh its status. Avoid starting a second payment while verification is pending. If the payment and ticket disagree, contact support below with the booking reference.', '/bookings', 'Check payment'],
  ['Refund', 'When is a refund complete?', 'A request starts the refund process. Open the payment receipt for each refund and look for Completed. Contact support if a refund fails or needs review.', '/bookings', 'Check refunds'],
  ['Booking', 'How do seat offers work?', 'The waiting queue is free. A seat offer appears in your inbox with a payment deadline. Open the offer and complete payment before the hold expires. A confirmed booking is required to travel.', '/inbox', 'Open inbox'],
  ['Account', 'Can I receive seat offers by email?', 'Open Preferences in your account and enable seat-offer emails. The inbox still works if you turn emails off.', '/account/preferences', 'Preferences'],
  ['Account', 'How do I reset my password?', 'Request a verification code at the registered email address. Never share your code with support.', '/forgot-password', 'Reset password'],
];

function RequestForm({ ticket, done }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try {
      if (ticket) await adminApi.act('help/' + ticket.id, data);
      else await client.post('/users/user/help', data);
      form.reset();
      done();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form className="space-y-4" onSubmit={send}>
    {!ticket && <label className="block">Topic<select className="input-field mt-1" name="category">
      {['Booking', 'Payment', 'Refund', 'Account', 'Other'].map(topic => <option key={topic}>{topic}</option>)}
    </select></label>}
    <label className="block">{ticket ? 'Reply to passenger' : 'What happened?'}
      <textarea required name={ticket ? 'reply' : 'message'} className="input-field mt-1" rows={4} minLength={10} maxLength={800} aria-describedby={'hint-' + (ticket?.id || 'new')} />
    </label>
    <p className="text-sm text-gray-600" id={'hint-' + (ticket?.id || 'new')}>10–800 characters. Never include passwords, one-time codes, bank details or identity documents.</p>
    {ticket && <label className="block">Internal reason<input name="reason" className="input-field mt-1" required minLength={3} maxLength={500} /></label>}
    {error && <p role="alert">{error}</p>}
    <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : ticket ? 'Send reply and close' : 'Submit request'}</button>
  </form>;
}

export function Requests({ staff = false }) {
  const [page, setPage] = useState(1);
  const [answered, setAnswered] = useState(false);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = () => setVersion(n => n + 1);
  useEffect(() => {
    let active = true;
    setError('');
    setData(null);
    const result = staff ? adminApi.read('help', { page, answered }) :
      client.get('/users/user/help', { params: { page } }).then(r => r.data.data);
    result.then(rows => {
      if (!active) return;
      if (page > Math.max(1, rows.totalPages)) setPage(Math.max(1, rows.totalPages));
      else setData(rows);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [page, answered, version, staff]);
  function sent() {
    setNotice(staff ? 'Reply sent. Request closed.' : 'Request submitted. Return here to read the reply.');
    setPage(1);
    refresh();
  }
  return <div className={staff ? '' : 'help-grid'}>
    {!staff && <section className="card">
      <h2 className="text-xl font-bold mb-4">Contact support</h2>
      <RequestForm done={sent} />
    </section>}
    <section className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{staff ? 'Passenger requests' : 'My requests'}</h2>
        {staff && <select aria-label="Queue" className="p-2 rounded-lg" value={String(answered)}
          onChange={e => { setAnswered(e.target.value === 'true'); setPage(1); setNotice(''); }}>
          <option value="false">Open · oldest first</option><option value="true">Answered</option>
        </select>}
        <button className="underline" onClick={refresh}>Refresh</button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading requests…</p> :
        !data.items.length ? <p className="card">{staff ? 'No requests in this queue.' : 'Your questions and replies will appear here.'}</p> :
        data.items.map(row => <article className="card space-y-3 break-words" key={row.id}>
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>{row.category} · {row.reply ? 'Answered' : 'Open'}</strong>
            <time className="text-sm">{formatDateTime(row.createdAt)}</time></div>
          <p className="whitespace-pre-wrap">{row.message}</p>
          {row.reply ? <div className="rounded-xl bg-primary-50 p-4">
            <strong>TRIVIO Support · {formatDateTime(row.repliedAt)}</strong><p className="whitespace-pre-wrap mt-2">{row.reply}</p>
          </div> : staff && <RequestForm ticket={row} done={sent} />}
        </article>)}
      {data?.totalPages > 1 && <div className="flex flex-wrap items-center gap-4">
        <button disabled={page === 1} className="btn-secondary" onClick={() => setPage(page - 1)}>Previous</button>
        <span>{page} / {data.totalPages}</span>
        <button disabled={page >= data.totalPages} className="btn-secondary" onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </section>
  </div>;
}

export default function HelpPage() {
  const [params] = useSearchParams();
  const contact = params.get('tab') === 'support';
  const userId = useAuthStore(s => s.user?.id);
  const [query, setQuery] = useState('');
  const matches = questions.filter(row => row.slice(0, 3).join(' ').toLowerCase().includes(query.toLowerCase().trim()));
  return <div className="page-container py-10">
    <span className="eyebrow">Passenger care</span>
    <h1 className="section-heading mt-2">Help centre</h1>
    <nav aria-label="Help topics" className="flex flex-wrap gap-3 my-6">
      <Link className={contact ? 'btn-secondary' : 'btn-primary'} to="/help">FAQs</Link>
      <Link className={contact ? 'btn-primary' : 'btn-secondary'} to="/help?tab=support">Support requests</Link>
    </nav>
    {contact ? userId ? <Requests key={userId} /> : <Link className="underline" to="/login?redirect=%2Fhelp%3Ftab%3Dsupport">Sign in to contact support</Link> :
      <section className="max-w-3xl space-y-3">
        <label className="block font-bold">Search help<input className="input-field my-3" type="search" placeholder="Try PNR, refund or seat offers" value={query} onChange={e => setQuery(e.target.value)} /></label>
        {!matches.length && <p role="status">No answers found. Try another term or open Support requests.</p>}
        {matches.map(([topic, title, text, path, action]) => <details className="card" key={title}>
          <summary className="cursor-pointer font-bold">{title}</summary>
          <p className="my-3 leading-relaxed">{text}</p><Link className="underline font-bold" to={path}>{action}</Link>
        </details>)}
      </section>}
  </div>;
}
