const displayTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
});

export default function JourneyTimes({ journey, hindi = false }) {
  if (!journey?.boardingAt || !journey.arrivalAt) return null;
  return (
    <div className="card mb-4 grid gap-4 sm:grid-cols-2">
      {[[journey.from, journey.boardingAt, hindi ? 'प्रस्थान' : 'Board'], [journey.to, journey.arrivalAt, hindi ? 'आगमन' : 'Arrive']].map(([station, instant, label]) => (
        <div key={label}>
          <p className="text-xs font-bold uppercase tracking-wide text-accent-700">{label}</p>
          <p className="font-bold">{station.name} ({station.code})</p>
          <time className="text-sm" dateTime={instant}>{displayTime.format(new Date(instant))} IST</time>
        </div>
      ))}
    </div>
  );
}
