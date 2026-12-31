import { useState, useEffect } from 'react';
import { adminApi } from '../../api/admin.api';
import { useToast } from '../ui/Toast';
import Button from '../ui/Button';
import { useSearchParams } from 'react-router-dom';
import { PublishStatus, RepeatSchedule } from './Operations';
import ScheduleImpact from './ScheduleImpact';
import Badge from '../ui/Badge';
import { formatDate } from '../../utils/format';

export default function ScheduleManager() {
  const [report, setReport] = useState(null);
  const [preview, setPreview] = useState(null);
  const [query] = useSearchParams();
  const [day, setDay] = useState(query.get('date') || '');
  const [trainFilter, setTrainFilter] = useState('');
  const [trains, setTrains] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [selectedTrain, setSelectedTrain] = useState('');
  const [date, setDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const showToast = useToast();

  useEffect(() => {
    adminApi.getTrains().then((res) => setTrains(res.data || [])).catch(() => {});
    fetchSchedules();
  }, []);

  const fetchSchedules = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getSchedules();
      setSchedules(res.data || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!selectedTrain || !date) { showToast('Select train and date', 'warning'); return; }
    setCreating(true);
    try {
      await adminApi.createSchedule({ trainId: selectedTrain, departureDate: date, reason: new FormData(e.currentTarget).get('reason') });
      showToast('Schedule created!', 'success');
      setSelectedTrain('');
      setDate('');
      fetchSchedules();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const rows = schedules.filter(s => (!day || s.departureDate.slice(0, 10) === day) &&
    (!trainFilter || s.trainId === trainFilter));

  return (
    <div>
      <form onSubmit={handleCreate} className="card mb-6">
        <h3 className="font-semibold mb-4">Create Schedule</h3>
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Train</label>
            <select value={selectedTrain} onChange={(e) => setSelectedTrain(e.target.value)} className="input-field" required>
              <option value="">Select train</option>
              {trains.map((t) => <option key={t.id} value={t.id}>{t.trainNumber} — {t.trainName}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Departure Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} min={today} className="input-field" required />
          </div>
          <label className="text-sm">Reason<input name="reason" required minLength={3} maxLength={500} className="input-field" /></label>
          <Button type="submit" loading={creating}>Create Schedule</Button>
        </div>
      </form>

      <RepeatSchedule trains={trains} refresh={fetchSchedules} />
      <div className="card">
        <h3 className="font-semibold mb-4">Schedules</h3>
        <div className="flex flex-wrap gap-3 mb-4">
          <label className="text-sm">Service date<input type="date" className="input-field" value={day} onChange={e => { setDay(e.target.value); setPreview(null); setReport(null); }} /></label>
          <label className="text-sm">Filter by train<select className="input-field" value={trainFilter} onChange={e => { setTrainFilter(e.target.value); setPreview(null); setReport(null); }}>
            <option value="">All trains</option>
            {trains.map(t => <option key={t.id} value={t.id}>{t.trainNumber} · {t.trainName}</option>)}
          </select></label>
        </div>
        {report && <PublishStatus key={report.id} schedule={report} refresh={fetchSchedules} close={() => setReport(null)} />}
        {preview && <ScheduleImpact key={preview.id} schedule={preview} close={() => setPreview(null)}
          complete={() => { setPreview(null); showToast('Schedule cancelled', 'success'); fetchSchedules(); }} />}
        {!loading && !rows.length && <p>No matching schedules.</p>}
        {loading ? <p className="text-center py-4 text-gray-400">Loading...</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-2 text-left">Train</th>
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="py-2">{s.train?.trainNumber || s.trainId} — {s.train?.trainName || ''}</td>
                    <td className="py-2">{formatDate(s.departureDate)}</td>
                    <td className="py-2"><Badge status={s.status} />{s.status === 'ACTIVE' && s.runningState && <p className="text-xs">{s.runningState.replaceAll('_', ' ')}</p>}</td>
                    <td className="py-2 text-right">
                      {s.status === 'ACTIVE' && <button className="underline mr-4" onClick={() => { setPreview(null); setReport(s); }}>Update status</button>}
                      <button className="underline font-semibold" onClick={() => { setReport(null); setPreview(s); }}>Review impact</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
