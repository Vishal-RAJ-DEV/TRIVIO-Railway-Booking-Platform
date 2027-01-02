import { useState } from 'react';
import { Link } from 'react-router-dom';
import { travelApi } from '../../api/travel.api';
import { useAuthStore } from '../../store/auth.store';

export default function SaveTravel({ details }) {
  const user = useAuthStore(s => s.user);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!user) return null;
  const key = JSON.stringify([user.id, details]);
  async function save() {
    setError('');
    setBusy(true);
    try {
      await travelApi.save(details);
      setSaved(key);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="text-sm font-bold">
    {saved === key ? <Link to="/saved" className="underline">Saved · View saved trips</Link>
      : <button className="underline" disabled={busy} onClick={save}>
        {details.kind === 'TRAIN' ? 'Favourite train' : 'Save search'}
      </button>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
}
