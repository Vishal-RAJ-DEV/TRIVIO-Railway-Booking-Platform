import { useState } from 'react';
import AdminTabs from '../components/admin/AdminTabs';
import StationManager from '../components/admin/StationManager';
import TrainManager from '../components/admin/TrainManager';
import RouteManager from '../components/admin/RouteManager';
import ScheduleManager from '../components/admin/ScheduleManager';

export default function AdminPage() {
  const [tab, setTab] = useState('Stations');

  return (
    <div className="page-shell"><div className="page-container py-9 md:py-12">
      <div className="mb-6"><span className="eyebrow">TRIVIO operations</span><h1 className="section-heading mt-2">Admin workspace</h1><p className="mt-2 text-sm text-gray-500">Manage stations, trains, routes and schedules.</p></div>
      <AdminTabs active={tab} onChange={setTab} />

      {tab === 'Stations' && <StationManager />}
      {tab === 'Trains' && <TrainManager />}
      {tab === 'Routes' && <RouteManager />}
      {tab === 'Schedules' && <ScheduleManager />}
    </div></div>
  );
}
