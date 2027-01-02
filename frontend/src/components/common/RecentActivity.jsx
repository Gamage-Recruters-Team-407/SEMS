import { useEffect, useState } from "react";
import { Activity, CalendarDays, Clock3 } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";
import API from "../../services/api";

const icons = { attendance: Clock3, leave: CalendarDays };

export default function RecentActivity() {
  const [activities, setActivities] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    API.get("/dashboard/activity")
      .then(res => setActivities(res.data.data))
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className="ep-panel admin-activity">
      <h2>Recent activity</h2>
      {failed ? <p role="alert">Activity unavailable</p> : !activities?.length ? (
        <p className="ep-empty">{activities ? "No recent activity" : "Loading activity…"}</p>
      ) : (
        <ol>
          {activities.map(({ name, message, date, type }, index) => {
            const Icon = icons[type] || Activity;
            const timestamp = parseISO(date || "");
            return (
              <li key={index}>
                <Icon size={16} aria-hidden="true" data-event={type} />
                <div>
                  <p><strong>{name}</strong> {message}</p>
                  {isValid(timestamp) && <time dateTime={date}>{format(timestamp, "dd MMM · h:mm a")}</time>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
