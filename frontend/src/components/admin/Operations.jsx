import { useState } from 'react';
import { adminApi } from '../../api/admin.api';
import { railwayDate } from '../search/SearchForm';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { Pending, useRecord } from './StaffPanel';

export function Activity() {
  const record = useRecord('analytics');
  if (!record.data) return <Pending record={record} />;
  const { days, waiting } = record.data;
  const peak = Math.max(1, ...days.map(d => d.bookings));
  return <section className="card my-5 space-y-3">
    <h2 className="font-bold text-lg">Booking activity · 7 days</h2>
    <p className="text-sm">Current status by booking creation date in IST. {waiting} passengers waiting now.</p>
    <div className="overflow-x-auto">
      <table className="w-full text-right text-sm">
        <thead><tr>{['Date', 'Bookings', 'Confirmed', 'Cancelled', 'Confirmed seats'].map(label =>
          <th key={label} className="px-2 py-2 first:text-left">{label}</th>)}</tr></thead>
        <tbody>{days.map(day => <tr key={day.date} className="border-t">
          <th className="text-left p-2 whitespace-nowrap">{day.date.slice(5)}</th>
          <td className="p-2"><div className="flex items-center gap-3 justify-end">
            <div aria-hidden="true" className="w-24 bg-gray-100 rounded-full">
              <div className="bg-primary-700 rounded-full h-2" style={{ width: (100 * day.bookings / peak) + '%' }} />
            </div>{day.bookings}</div></td>
          <td className="p-2">{day.confirmed}</td><td className="p-2">{day.cancelled}</td><td className="p-2">{day.seats}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export function PublishStatus({ schedule, close, refresh }) {
  const [state, setState] = useState(schedule.runningState || 'ON_TIME');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      await adminApi.act('running/' + schedule.id, { ...fields, runningState: state, delayMinutes: Number(fields.delayMinutes) });
      refresh();
      close();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-3 rounded-xl border p-4 my-4">
    <h3 className="font-bold">Publish service report · {schedule.train.trainNumber} · {schedule.departureDate.slice(0, 10)}</h3>
    <label className="block text-sm">Running status
      <select className="input-field" autoFocus value={state} onChange={e => setState(e.target.value)}>
        {['ON_TIME','DELAYED','DISRUPTED','ARRIVED'].map(value =>
          <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
      </select>
    </label>
    {state === 'DELAYED' && <Input label="Delay in minutes" name="delayMinutes" type="number" required
      min="1" max="1440" defaultValue={schedule.delayMinutes || ''} />}
    <Input label="Public message" name="publicNote" required={state === 'DISRUPTED'} maxLength={240} />
    <Input label="Internal reason" name="reason" required minLength={3} maxLength={500} />
    <p className="text-sm">This report appears on timetables and booking details. It leaves departure times and ticket validity unchanged.</p>
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-3 flex-wrap">
      <Button loading={busy}>Publish report</Button>
      <button type="button" disabled={busy} onClick={close}>Close</button>
    </div>
  </form>;
}

export function RepeatSchedule({ trains, refresh }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const trainId = form.get('train');
    const reason = form.get('reason').trim();
    if (reason.length < 3) return setError('Provide a reason for the batch.');
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!preview) {
        const dates = await adminApi.act('recurrence/' + trainId, {
          start: form.get('start'), end: form.get('end'), weekdays: form.getAll('weekday').map(Number),
        });
        setPreview(dates);
        return;
      }
      let created = 0;
      for (const { date, status } of preview) {
        if (status !== 'NEW') continue;
        setMessage('Creating ' + date + ' · ' + created + ' completed');
        await adminApi.createSchedule({ trainId, departureDate: date, reason });
        created++;
      }
      setMessage(created + (created === 1 ? ' departure' : ' departures') + ' created. Existing dates were preserved.');
      refresh();
      setPreview(null);
    } catch (err) {
      if (preview) {
        setMessage('Batch stopped. Check the schedules and preview again before continuing.');
        refresh();
      }
      setPreview(null);
      setError(err.message);
    } finally { setBusy(false); }
  }
  const count = preview?.filter(row => row.status === 'NEW').length;
  return <details className="card mb-6">
    <summary className="cursor-pointer font-bold">Repeat a schedule by weekday</summary>
    <form onSubmit={submit} className="space-y-3 mt-4">
      <p className="text-sm">Select up to 31 departures in a 90-day range. Dates refer to departure from the origin in IST.</p>
      <fieldset disabled={busy} onChange={() => { setPreview(null); setError(''); setMessage(''); }} className="space-y-3 min-w-0">
        <label className="block text-sm">Train to repeat<select className="input-field" name="train" required>
          <option value="">Choose train</option>
          {trains.map(t => <option value={t.id} key={t.id}>{t.trainNumber} · {t.trainName}</option>)}
        </select></label>
        <div className="grid sm:grid-cols-2 gap-3">
          <Input label="First date" type="date" name="start" min={railwayDate()} required />
          <Input label="Last date" type="date" name="end" min={railwayDate()} required />
        </div>
        <div className="flex flex-wrap gap-3">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day, i) =>
          <label key={day}><input type="checkbox" name="weekday" value={i} /> {day}</label>)}</div>
        <Input label="Reason for recurring departures" name="reason" required minLength={3} maxLength={500} />
      </fieldset>
      {preview && <ul className="flex flex-wrap gap-2 text-sm">{preview.map(row =>
        <li className="bg-cream-100 p-2 rounded-lg" key={row.date}>{row.date} · {row.status === 'NEW' ? 'New' : 'Skip ' + row.status}</li>)}</ul>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <Button loading={busy} disabled={count === 0}>{preview ? 'Create ' + count + (count === 1 ? ' departure' : ' departures') : 'Preview dates'}</Button>
    </form>
  </details>;
}
