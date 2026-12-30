import JourneyTimes from '../booking/JourneyTimes';

export default function AvailabilitySummary({ availability, train, onRefresh }) {
  return <>
    <JourneyTimes journey={train} />
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="font-bold">{availability.available} of {availability.totalSeats} seats available on this segment</p>
      <button className="btn-secondary" onClick={onRefresh}>Refresh seats</button>
    </div>
  </>;
}
