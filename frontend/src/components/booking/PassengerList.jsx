import { seatLabel } from '../../utils/coaches';
import { useEffect, useState } from 'react';
import { accountApi } from '../../api/account.api';
import PassengerForm from './PassengerForm';

export default function PassengerList({ seats, register, errors, setValue }) {
  const [people, setPeople] = useState([]);
  useEffect(() => {
    let active = true;
    accountApi.passengers().then(rows => { if (active) setPeople(rows); })
      .catch(() => { if (active) setPeople(null); });
    return () => { active = false; };
  }, []);
  function fill(event, index) {
    const person = people.find(row => row.id === event.target.value);
    if (person) for (const key of ['name', 'age', 'gender']) {
      setValue('passengers.' + index + '.' + key, person[key], { shouldValidate: true, shouldDirty: true });
    }
    event.target.value = '';
  }
  return (
    <div className="space-y-3">
      <h3 className="text-lg font-semibold">Passenger Details</h3>
      {people === null && <p role="status">Saved passengers unavailable. Enter details below.</p>}
      {seats.map((seat, i) => (
        <div key={seat.seatId}>
          {!!people?.length && <label className="block text-sm mb-2">Saved passenger for seat #{seatLabel(seat)}
            <select className="input-field mt-1" defaultValue="" onChange={event => fill(event, i)}>
              <option value="">Copy details from a saved traveler</option>
              {people.map(person => <option key={person.id} value={person.id}>{person.name} · {person.age}</option>)}
            </select>
          </label>}
          <PassengerForm index={i} seat={seat} register={register} errors={errors} />
        </div>
      ))}
    </div>
  );
}
