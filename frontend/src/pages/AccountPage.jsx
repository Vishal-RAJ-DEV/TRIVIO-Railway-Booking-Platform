import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { accountApi } from '../api/account.api';
import { bookingApi } from '../api/booking.api';
import { useAuthStore } from '../store/auth.store';
import { SEAT_TYPES, SEAT_TYPE_LABELS } from '../utils/constants';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import BookingCard from '../components/bookings/BookingCard';

const sections = { overview: 'Overview', profile: 'Profile', passengers: 'Passengers', preferences: 'Preferences', security: 'Security' };
const destinations = key => key === 'overview' ? '/account' : '/account/' + key;

function Overview() {
  const [next, setNext] = useState();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    bookingApi.list('CONFIRMED', 1, 1, 'upcoming')
      .then(({ data }) => { if (active) setNext(data.bookings[0] || null); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);
  return <>
    <h2 className="text-xl font-bold mb-4">Next confirmed trip</h2>
    {error ? <p role="alert">{error}</p> : next === undefined ? 'Checking your trips…' : next
      ? <BookingCard booking={next} /> : <p>No upcoming trips. <Link className="underline" to="/search">Find a train</Link></p>}
    <Link className="inline-block mt-4 underline" to="/bookings">View tickets and receipts →</Link>
    <h2 className="font-bold text-xl mt-8 mb-4">Plan and manage</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      {[
        ['/saved', 'Saved journeys', 'Check fares for a different date'],
        ['/inbox', 'Travel inbox', 'Review offers and booking updates'],
        ['/account/passengers', 'Passenger list', 'Manage your saved travellers'],
        ['/help?tab=support', 'Support requests', 'Ask a question or review replies'],
      ].map(([path, title, hint]) => <Link key={path} className="rounded-xl p-4 bg-primary-50 hover:bg-primary-100" to={path}>
        <strong>{title} →</strong><span className="block text-sm mt-1">{hint}</span>
      </Link>)}
    </div>
  </>;
}

function Details({ user, preferences, run, busy }) {
  function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (preferences) {
      fields.offerEmails = !!fields.offerEmails;
      fields.confirmationEmails = !!fields.confirmationEmails;
      fields.preferredBerth ||= null;
    }
    run(async () => {
      const result = await accountApi.update(fields);
      if (useAuthStore.getState().user?.id === user.id) useAuthStore.getState().setUser(result.user);
    }, 'Changes saved.');
  }
  return <form className="space-y-5" onSubmit={submit}>
    {preferences ? <>
      <label className="block">Preferred berth
        <select name="preferredBerth" className="input-field mt-1" defaultValue={user.preferredBerth || ''}>
          <option value="">Show all berths</option>
          {SEAT_TYPES.map(type => <option key={type} value={type}>{SEAT_TYPE_LABELS[type]}</option>)}
        </select>
      </label>
      <p className="text-sm text-gray-600">We’ll start with this filter on the seat map. You can change it on each trip.</p>
      <label className="block">Ticket language
        <select name="language" className="input-field mt-1" defaultValue={user.language || 'en'}>
          <option value="en">English</option><option value="hi">हिन्दी</option>
        </select>
      </label>
      <label className="flex items-center gap-3"><input type="checkbox" name="confirmationEmails" defaultChecked={user.confirmationEmails !== false} />Email me booking confirmations</label>
      <label className="flex items-center gap-3"><input type="checkbox" name="offerEmails" defaultChecked={!!user.offerEmails} />Email me when a waitlisted seat is on hold</label>
      <p className="text-sm text-gray-600">Check your inbox in TRIVIO for time-sensitive offers. Security codes, cancellation and failure notices stay on.</p>
    </> : <>
      <div className="grid sm:grid-cols-2 gap-4">
        <Input label="First name" name="firstName" defaultValue={user.firstName} required maxLength={100} />
        <Input label="Last name" name="lastName" defaultValue={user.lastName} maxLength={100} />
      </div>
      <Input label={user.emailVerified ? 'Verified email' : 'Email'} value={user.email} readOnly />
    </>}
    <Button loading={busy}>Save changes</Button>
  </form>;
}

function Passengers({ run, busy }) {
  const [list, setList] = useState();
  const [edit, setEdit] = useState(null);
  const [remove, setRemove] = useState(null);
  useEffect(() => { run(async () => setList(await accountApi.passengers())); }, []);
  function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    run(async () => {
      const saved = await accountApi.save(edit?.id, { ...fields, age: Number(fields.age) });
      setList(rows => [...rows.filter(row => row.id !== saved.id), saved]);
      setEdit(null);
    }, 'Passenger saved.');
  }
  return <>
    <p className="mb-4 text-sm text-gray-600">Choose a traveler at checkout. Changes here leave existing tickets unchanged.</p>
    {list?.length === 0 && <p>No saved passengers yet.</p>}
    {list?.map(person => <div key={person.id} className="flex flex-wrap items-center gap-3 border-b py-4">
      <div className="flex-1 min-w-32 break-words"><strong>{person.name}</strong><p className="text-sm text-gray-600">{person.age} years · {person.gender}</p></div>
      {remove === person.id ? <>
        <button disabled={busy} className="text-red-700 font-bold" onClick={() => run(async () => {
          await accountApi.remove(person.id);
          setList(rows => rows.filter(row => row.id !== person.id));
          if (edit?.id === person.id) setEdit(null);
          setRemove(null);
        }, 'Passenger removed.')}>Confirm removal</button>
        <button onClick={() => setRemove(null)}>Keep</button>
      </> : <>
        <button className="underline" onClick={() => setEdit(person)}>Edit</button>
        <button className="text-red-700" onClick={() => setRemove(person.id)}>Remove</button>
      </>}
    </div>)}
    {list && (edit ? <form key={edit.id || 'new'} onSubmit={submit} className="space-y-4 mt-5">
      <Input name="name" label="Full name" required maxLength={100} defaultValue={edit.name} />
      <div className="grid grid-cols-2 gap-3">
        <Input name="age" label="Age" type="number" min={1} max={120} required defaultValue={edit.age} />
        <label className="text-sm">Gender<select className="input-field mt-1" name="gender" defaultValue={edit.gender || ''} required>
          <option value="">Select</option><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
        </select></label>
      </div>
      <Button loading={busy}>Save passenger</Button>
      <button type="button" className="ml-4 underline" onClick={() => setEdit(null)}>Cancel</button>
    </form> : <Button className="mt-5" onClick={() => setEdit({})}>Add passenger</Button>)}
  </>;
}

function Security({ run, busy }) {
  const [info, setInfo] = useState(null);
  const navigate = useNavigate();
  useEffect(() => { run(async () => setInfo(await accountApi.security())); }, []);
  if (!info) return null;
  function change(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    run(async () => {
      await accountApi.password(fields);
      useAuthStore.getState().logout();
      navigate('/login', { replace: true });
    });
  }
  return <>
    <p className="mb-5">Sign-in methods · {[...(info.hasPassword ? ['Password'] : []), ...info.providers].join(', ')}</p>
    <h3 className="font-bold">Active sessions</h3>
    {info.sessions.map(session => <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3 border-b text-sm">
      <span>Signed in {new Date(session.startedAt).toLocaleString()}</span>
      {session.current ? <strong>This session</strong> : <button disabled={busy} className="underline" onClick={() => run(async () => {
        await accountApi.revoke(session.id);
        setInfo(await accountApi.security());
      }, 'Session signed out.')}>Sign out session</button>}
    </div>)}
    {info.hasPassword && <form className="mt-6 space-y-4" onSubmit={change}>
      <h3 className="font-bold">Change password</h3>
      <Input name="currentPassword" type="password" autoComplete="current-password" label="Current password" required />
      <Input name="password" type="password" autoComplete="new-password" label="New password · 10 characters minimum" minLength={10} required />
      <Button loading={busy}>Change password and sign out everywhere</Button>
    </form>}
  </>;
}

function Panel({ section, user }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  async function run(task, message = '') {
    setBusy(true); setNotice(''); setError('');
    try { await task(); setNotice(message); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const props = { user, run, busy };
  return <section className="card min-w-0">
    {section !== 'overview' && <h2 className="text-xl font-bold mb-5">{sections[section]}</h2>}
    {section === 'overview' && <Overview />}
    {['profile', 'preferences'].includes(section) && <Details {...props} preferences={section === 'preferences'} />}
    {section === 'passengers' && <Passengers {...props} />}
    {section === 'security' && <Security {...props} />}
    {busy && <p role="status" className="mt-3">Working…</p>}
    {notice && <p role="status" className="mt-3 text-green-800">{notice}</p>}
    {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
  </section>;
}

export default function AccountPage() {
  const user = useAuthStore(s => s.user);
  const { section = 'overview' } = useParams();
  if (!user) return null;
  return <div className="page-shell"><div className="page-container py-9">
    <span className="eyebrow">My account</span>
    <h1 className="section-heading mt-2 mb-7 break-words">{user.firstName} {user.lastName}</h1>
    <div className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)] items-start">
      <nav aria-label="Account sections" className="flex flex-wrap gap-1 md:flex-col">
        {Object.entries(sections).map(([key, title]) => <NavLink end key={key} to={destinations(key)}
          className={({ isActive }) => 'rounded-xl py-3 px-4 font-semibold text-sm ' + (isActive ? 'bg-primary-900 text-white' : 'hover:bg-white')}>{title}</NavLink>)}
      </nav>
      <Panel key={user.id + section} section={Object.hasOwn(sections, section) ? section : 'overview'} user={user} />
    </div>
  </div></div>;
}
