import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { adminApi } from '../api/admin.api';
import Spinner from '../components/ui/Spinner';

export default function AdminRoute() {
  const [access, setAccess] = useState('checking');

  useEffect(() => {
    let active = true;
    adminApi.checkAccess()
      .then(info => { if (active) setAccess(info); })
      .catch(() => { if (active) setAccess('denied'); });
    return () => { active = false; };
  }, []);

  if (access === 'checking') {
    return <div className="flex min-h-[50vh] items-center justify-center"><Spinner size="lg" /></div>;
  }
  if (!Array.isArray(access?.permissions)) return <Navigate to="/" replace />;
  return <Outlet context={access} />;
}
