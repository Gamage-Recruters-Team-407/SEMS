import { useState, useEffect, useCallback } from 'react';
import { Users, Clock, CalendarCheck } from 'lucide-react';
import API from '../../services/api';

const DashboardStats = () => {
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);

  const fetchStats = useCallback(() => {
    API.get('/dashboard/stats')
      .then(res => {
        setStats(res.data.data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    fetchStats();

    // Poll every 5 minutes (only while visible); Supabase Presence handles live status.
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchStats();
      }
    }, 300000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  const cards = [
    [Users, "Active employees", stats?.totalEmployees],
    [Clock, "Checked in today", stats?.presentToday],
    [CalendarCheck, "On leave today", stats?.onLeave],
  ];

  return (
    <section aria-label="Workforce summary">
      <dl className="admin-stats">
        {cards.map(([Icon, label, value]) => (
          <div key={label} className="ep-panel">
            <dt><Icon size={21} aria-hidden="true" />{label}</dt>
            <dd>{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {failed && <p role="alert">Could not refresh totals. <button onClick={fetchStats}>Retry</button></p>}
    </section>
  );
};

export default DashboardStats;
