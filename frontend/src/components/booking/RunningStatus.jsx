import { useEffect, useState } from 'react';
import { travelApi } from '../../api/travel.api';

export default function RunningStatus({ scheduleId }) {
  const [record, setRecord] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!scheduleId) return;
    let active = true;
    travelApi.running(scheduleId).then(data => { if (active) setRecord(data); })
      .catch(() => { if (active) setRecord({ id: scheduleId, error: true }); });
    return () => { active = false; };
  }, [scheduleId, version]);
  if (!scheduleId) return null;
  const report = record?.id === scheduleId ? record : null;
  return <section className="card mb-4 text-sm space-y-2">
    <div className="flex flex-wrap gap-3 justify-between">
      <h2 className="font-bold">Running status · TRIVIO Operations</h2>
      <button className="underline" onClick={() => setVersion(v => v + 1)}>Refresh report</button>
    </div>
    <div role="status">
      {!report ? 'Checking for staff updates…' : report.error ? 'Report unavailable. Try again.' :
        report.status === 'CANCELLED' ? 'Service cancelled' : !report.reportedAt ? 'No staff report for this departure yet.' : <>
          <p className="font-bold">{report.runningState.replaceAll('_', ' ')} {report.delayMinutes && report.delayMinutes + ' min'}</p>
          {report.publicNote && <p className="break-words">{report.publicNote}</p>}
          <p>Reported {new Date(report.reportedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · Scheduled times shown separately</p>
        </>}
    </div>
  </section>;
}
