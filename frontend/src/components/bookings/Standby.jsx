import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { bookingApi } from '../../api/booking.api';
import { classNames } from '../../utils/coaches';
import { formatCurrency } from '../../utils/format';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';

export function JoinStandby({ journey, scheduleId, seats }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const travelClass = seats[0]?.travelClass || 'STANDARD';
  const price = Math.max(...seats.map(s => s.price));
  if (!seats.length || seats.some(s => s.segmentStatus === 'AVAILABLE')) return null;

  async function join(event) {
    event.preventDefault();
    const { name, age, gender } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await bookingApi.joinStandby({
        scheduleId, fromStationId: journey.from.stationId, toStationId: journey.to.stationId,
        travelClass, price, passenger: { name, age: Number(age), gender },
      });
      navigate('/bookings');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <form onSubmit={join} className="card mb-5 space-y-4">
    <h2 className="text-lg font-bold">{classNames[travelClass] || 'Standard'} sold out</h2>
    <p>Join free for one passenger. The first person in line gets RAC priority for the next available berth.
      No shared berths. A queue position does not guarantee travel.</p>
    <p className="text-sm">Check My Bookings for a temporary hold. Pay up to {formatCurrency(price)} before it expires to confirm.
      No automatic charge.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <Input label="Passenger name" required maxLength={100} name="name" />
      <Input label="Age" name="age" required type="number" min="1" max="120" />
      <Select label="Gender" name="gender" required placeholder="Select" options={[
        { value: 'FEMALE', label: 'Female' }, { value: 'MALE', label: 'Male' }, { value: 'OTHER', label: 'Other' },
      ]} />
    </div>
    {error && <p role="alert">{error}</p>}
    <Button loading={busy}>Join waitlist</Button>
  </form>;
}

export function BookingTools() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState([]);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(null);

  useEffect(() => {
    let active = true;
    let timer;
    async function load() {
      try {
        const data = await bookingApi.standby();
        if (!active) return;
        setEntries(data);
        setLoadError('');
        if (data.length) timer = setTimeout(load, 30000);
      } catch (err) { if (active) setLoadError(err.message); }
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, [version]);

  async function lookup(event) {
    event.preventDefault();
    const pnr = new FormData(event.currentTarget).get('pnr');
    setError('');
    setBusy(true);
    try {
      const record = await bookingApi.byPnr(pnr);
      navigate('/bookings/' + record.id);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function leave(id) {
    setBusy(true);
    try {
      await bookingApi.leaveStandby(id);
      setLeaving(null);
      setVersion(v => v + 1);
    } catch (err) { setLoadError(err.message); }
    finally { setBusy(false); }
  }

  return <section className="card mb-5 space-y-4">
    <form onSubmit={lookup} className="flex flex-wrap gap-3 items-end">
      <Input label="Check your TRIVIO PNR" name="pnr" inputMode="numeric" maxLength={10} pattern="[0-9]{10}"
        placeholder="10-digit number" required className="flex-1 min-w-0" />
      <Button loading={busy}>Check status</Button>
    </form>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {(entries.length > 0 || loadError) && <div className="flex flex-wrap justify-between gap-2">
      <h2 className="font-bold">Waitlist and seat offers</h2>
      <button className="underline" onClick={() => setVersion(v => v + 1)}>Refresh queue</button>
    </div>}
    {loadError && <p role="alert">{loadError}</p>}
    {entries.map(({ id, journey, travelClass, status, rank, offer }) => <article key={id} className="border-t pt-3 space-y-2">
      <h3 className="font-semibold">{journey.from.name} → {journey.to.name} · {classNames[travelClass] || 'Standard'}</h3>
      <p className="text-sm">{journey.trainName} · {new Date(journey.boardingAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
      {offer ? <div role="status">
        <p>Berth held until {new Date(offer.lockExpiresAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
        <Link to={'/bookings/' + offer.id} className="underline font-bold">Review and pay · PNR {offer.pnr}</Link>
      </div> : <>
        <p role="status">{status === 'RAC' ? 'RAC priority · first in line' : 'Waitlist · position ' + rank} · No seat confirmed</p>
        {leaving === id ? <div className="flex gap-3 flex-wrap">
          <Button variant="danger" loading={busy} onClick={() => leave(id)}>Confirm leaving queue</Button>
          <button onClick={() => setLeaving(null)}>Keep my place</button>
        </div> : <button className="underline" onClick={() => setLeaving(id)}>Leave queue</button>}
      </>}
    </article>)}
  </section>;
}
