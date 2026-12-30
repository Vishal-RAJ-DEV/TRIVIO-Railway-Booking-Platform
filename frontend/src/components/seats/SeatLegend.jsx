const items = [
  { label: 'Available', color: 'bg-green-100 border-green-400' },
  { label: 'Selected', color: 'bg-accent-500 border-accent-600' },
  { label: 'Unavailable', color: 'bg-gray-100 border-gray-300' },
];

export default function SeatLegend() {
  return (
    <div className="flex flex-wrap gap-4 mb-4">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-2">
          <span className={`w-5 h-5 rounded border-2 ${item.color}`} />
          <span className="text-xs text-gray-600">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
