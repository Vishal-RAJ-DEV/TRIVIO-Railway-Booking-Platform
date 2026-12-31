import { classNames } from '../../utils/coaches';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Button from '../ui/Button';

export function newCoach() {
  return { coachCode: '', travelClass: 'SL', bays: 9, price: '' };
}

export default function CoachPlan({ coaches, onChange }) {
  const update = (i, field, value) => onChange(coaches.map((coach, index) =>
    index === i ? { ...coach, [field]: value } : coach));
  return <div className="space-y-3 mb-4">
    <p className="text-sm">Use one fare per class. Each coach starts at berth 1.</p>
    {coaches.map((coach, i) => <fieldset key={i} className="rounded-xl border p-3">
      <legend className="px-2 font-semibold">Coach {i + 1}</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input label="Coach code" placeholder="S1" required pattern="[A-Za-z][A-Za-z0-9]{0,5}" value={coach.coachCode}
          onChange={e => update(i, 'coachCode', e.target.value.toUpperCase())} />
        <Select label="Travel class" value={coach.travelClass} onChange={e => update(i, 'travelClass', e.target.value)}
          options={Object.entries(classNames).map(([value, label]) => ({ value, label }))} />
        <Input label="Bays" type="number" required min="1" max="10" value={coach.bays}
          onChange={e => update(i, 'bays', e.target.value)} />
        <Input label="Fare (INR)" type="number" required min="1" max="100000" value={coach.price}
          onChange={e => update(i, 'price', e.target.value)} />
      </div>
      <div className="mt-3 flex justify-between text-sm">
        <span>{coach.bays * (coach.travelClass === '2A' ? 6 : 8)} berths</span>
        {coaches.length > 1 && <button type="button" className="text-red-700 underline"
          onClick={() => onChange(coaches.filter((_, index) => index !== i))}>Remove coach {i + 1}</button>}
      </div>
    </fieldset>)}
    <Button type="button" variant="secondary" disabled={coaches.length >= 24}
      onClick={() => onChange([...coaches, newCoach()])}>Add coach</Button>
  </div>;
}
