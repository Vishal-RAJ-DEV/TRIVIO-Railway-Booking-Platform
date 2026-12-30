import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { Action, BookingRow, Directory, Pending, useRecord } from './StaffPanel';
import Badge from '../ui/Badge';
import { formatDate } from '../../utils/format';

const descriptions = {
  PASSENGER: 'Personal bookings and profile only',
  SUPPORT: 'Masked accounts, booking history and support notes',
  OPERATIONS: 'Stations, routes, trains, schedules and inventory checks',
  FINANCE: 'Payment review and eligible refund retries',
  ADMINISTRATOR: 'All staff tools, account access and audit history',
};

function AccessControls({ user, reload }) {
  const current = useAuthStore(s => s.user?.id);
  const [role, setRole] = useState(user.role);
  if (user.protectedAccount || user.id === current) return <p className="mt-5">Protected account · Access cannot be changed here.</p>;
  const path = 'users/' + user.id + '/';
  return <div className="mt-6 border-t pt-5 space-y-4">
    <label className="block">Staff role
      <select className="input-field mt-1" value={role} onChange={event => setRole(event.target.value)}>
        {Object.keys(descriptions).map(key => <option key={key}>{key}</option>)}
      </select>
    </label>
    <p>{descriptions[role]}</p>
    <div className="flex flex-wrap gap-4">
      {role !== user.role && <Action key={role} label="Change role" fields={{ role }} path={path + 'role'}
        description={'Assign ' + role + ' and sign this user out everywhere.'} complete={reload} />}
      <Action label={user.suspended ? 'Restore account' : 'Suspend account'} path={path + (user.suspended ? 'restore' : 'suspend')}
        description={user.suspended ? 'Allow future sign-ins.' : 'Block new sign-ins and end every active session. Existing bookings are unchanged.'} complete={reload} />
      <Action label="Revoke sessions" path={path + 'revoke'} description="Sign this user out on all devices." complete={reload} />
    </div>
  </div>;
}

export default function UserManager({ id, manage, roles }) {
  const record = useRecord(id && 'users/' + id);
  const user = record.data;
  if (!id) return <>
    {roles && <dl className="card mb-4 grid gap-3 text-sm">{Object.entries(descriptions).map(([role, text]) =>
      <div key={role}><dt className="font-bold">{role}</dt><dd>{text}</dd></div>)}</dl>}
    <Directory resource="users" title={roles ? 'Account roles' : 'User directory'}>{row =>
      <Link to={'/admin/users/' + row.id} className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><strong>{row.firstName} {row.lastName}</strong><p>{row.email}</p><p className="text-xs text-gray-600">{row.id}</p></div>
        <span>{row.role}</span><Badge status={row.suspended ? 'SUSPENDED' : 'ACTIVE'} />
      </Link>}
    </Directory>
  </>;
  if (!user) return <Pending record={record} />;
  return <div className="grid gap-5">
    <section className="card break-words">
      <Link className="text-sm underline" to="/admin/users">← Directory</Link>
      <h2 className="text-xl font-bold mt-4">{user.firstName} {user.lastName}</h2>
      <p>{user.email} · {user.emailVerified ? 'Verified' : 'Unverified'}</p>
      <p className="text-sm text-gray-600 mt-1">Joined {formatDate(user.createdAt)} · {user.role} · {user.suspended ? 'Suspended' : 'Active'}</p>
      {manage && <AccessControls user={user} reload={record.reload} />}
    </section>
    <Directory resource="bookings" title="Related bookings" params={{ userId: id }}>{row => <BookingRow row={row} />}</Directory>
  </div>;
}
