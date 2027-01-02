import { Link, NavLink, useOutletContext, useParams } from 'react-router-dom';
import Diagnostics from '../components/admin/Diagnostics';
import { Requests } from './HelpPage';
import { Activity } from '../components/admin/Operations';
import StationManager from '../components/admin/StationManager';
import TrainManager from '../components/admin/TrainManager';
import RouteManager from '../components/admin/RouteManager';
import ScheduleManager from '../components/admin/ScheduleManager';
import UserManager from '../components/admin/UserManager';
import BookingManager from '../components/admin/BookingManager';
import PaymentManager, { PaymentSummary } from '../components/admin/PaymentManager';
import { Audit, Pending, useRecord } from '../components/admin/StaffPanel';

const sections = [
  ['help', 'Support requests', 'notes.write'],
  ['users', 'Users', 'users.read'], ['bookings', 'Bookings', 'bookings.read'],
  ['schedules', 'Schedules', 'railway.manage'], ['stations', 'Stations', 'railway.manage'],
  ['trains', 'Trains', 'railway.manage'], ['routes', 'Routes', 'railway.manage'],
  ['payments', 'Payments', 'payments.read'], ['refunds', 'Refunds', 'refunds.retry'],
  ['diagnostics', 'Diagnostics', 'audit.read'],
  ['roles', 'Roles', 'users.manage'], ['audit', 'Audit history', 'audit.read'],
];

function Overview({ can }) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const trains = useRecord(can('railway.manage') && 'schedules/schedule', { date: today, status: 'ACTIVE' });
  const requests = useRecord(can('notes.write') && 'help');
  const pending = useRecord(can('bookings.read') && 'bookings', { status: 'PAYMENT_PENDING' });
  return <>
    {can('payments.read') && <PaymentSummary />}
    {can('railway.manage') && <Activity />}
    <div className="grid sm:grid-cols-2 gap-4">
      {can('notes.write') && <section className="card">
        <h2 className="font-bold">Open support requests</h2>
        {requests.data ? <p className="text-3xl font-bold my-3">{requests.data.total}</p> : <Pending record={requests} />}
        <Link className="underline text-sm" to="/admin/help">Answer passengers →</Link>
      </section>}
      {can('railway.manage') && <section className="card">
        <h2 className="font-bold">Departures today · IST</h2>
        {trains.data ? <p className="text-3xl font-bold my-3">{trains.data.length}</p> : <Pending record={trains} />}
        <Link className="underline text-sm" to={'/admin/schedules?date=' + today}>Review schedules →</Link>
      </section>}
      {can('bookings.read') && <section className="card">
        <h2 className="font-bold">Awaiting payment</h2>
        {pending.data ? <p className="text-3xl font-bold my-3">{pending.data.total}</p> : <Pending record={pending} />}
        <Link className="underline text-sm" to="/admin/bookings?status=PAYMENT_PENDING">Inspect bookings →</Link>
      </section>}
      {can('payments.read') && <Link className="card font-bold" to="/admin/refunds">Review charges and refunds →</Link>}
      {can('audit.read') && <Link className="card font-bold" to="/admin/audit?outcome=REVIEW">Check unresolved actions →</Link>}
    </div>
  </>;
}

export default function AdminPage() {
  const { role, permissions } = useOutletContext();
  const { section, id } = useParams();
  const can = permission => permissions.includes(permission);
  const visible = sections.filter(([, , permission]) => can(permission));
  const current = visible.find(([name]) => name === section);
  return (
    <div className="page-shell"><div className="page-container py-9 md:py-12">
      <span className="eyebrow">TRIVIO operations · {role}</span>
      <h1 className="section-heading mt-2 mb-6">{current?.[1] || 'Staff workspace'}</h1>
      <div className="staff-layout">
      <nav aria-label="Staff tools" className="flex flex-wrap gap-2 mb-7">
        {[['', 'Overview'], ...visible].map(([name, title]) => <NavLink key={name} end={!name}
          to={name ? '/admin/' + name : '/admin'}
          className={({ isActive }) => 'rounded-full px-4 py-2 text-sm font-bold ' +
            (isActive ? 'bg-primary-900 text-white' : 'bg-white hover:bg-orange-50')}>{title}</NavLink>)}
      </nav>
      <div className="staff-content" key={section + (id || '')}>
        {!section && <Overview can={can} />}
        {section && !current && <p role="alert">This tool is unavailable for your role.</p>}
        {current && <>
          {section === 'help' && <Requests staff />}
          {section === 'users' && <UserManager id={id} manage={can('users.manage')} />}
          {section === 'roles' && <UserManager roles />}
          {section === 'bookings' && <BookingManager id={id} />}
          {section === 'payments' && <PaymentManager />}
          {section === 'refunds' && <PaymentManager refunds />}
          {section === 'diagnostics' && <Diagnostics />}
          {section === 'audit' && <Audit />}
          {section === 'stations' && <StationManager />}
          {section === 'trains' && <TrainManager />}
          {section === 'routes' && <RouteManager />}
          {section === 'schedules' && <ScheduleManager />}
        </>}
      </div>
    </div></div></div>
  );
}
