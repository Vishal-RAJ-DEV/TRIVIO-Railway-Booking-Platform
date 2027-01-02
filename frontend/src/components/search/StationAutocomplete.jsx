import { useEffect, useId, useState } from 'react';
import { searchApi } from '../../api/search.api';

export default function StationAutocomplete({ label, value, onChange }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [index, setIndex] = useState(-1);
  const [message, setMessage] = useState('');
  const query = value.text.trim();

  useEffect(() => {
    setIndex(-1);
    setItems([]);
    setMessage('');
    if (!open || query.length < 2 || value.code) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await searchApi.autocomplete(query);
        if (!active) return;
        setItems([...new Map(data.map(item => [item.code, item])).values()]);
        if (!data.length) setMessage('No matching stations');
      } catch {
        if (active) setMessage('Suggestions unavailable. Enter a station code.');
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [open, query, value.code]);

  useEffect(() => {
    if (open && index >= 0) document.getElementById(id + index)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, open, index]);

  function select(item) {
    onChange({ text: item.name + ' (' + item.code + ')', code: item.code });
    setOpen(false);
  }

  function keyDown(event) {
    if (event.key === 'Escape') setOpen(false);
    if (!items.length) return;
    if (event.key === 'Enter' && index >= 0) {
      event.preventDefault();
      select(items[index]);
    }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      setIndex(event.key === 'ArrowDown' ? (index + 1) % items.length : index <= 0 ? items.length - 1 : index - 1);
    }
  }

  return <div className="relative min-w-0">
    <label htmlFor={id}>{label}</label>
    <input id={id} className="input-field" required placeholder="Station or code" autoComplete="off"
      role="combobox" aria-expanded={open && !!items.length} aria-autocomplete="list"
      aria-controls={open && items.length ? id + '-options' : undefined} aria-activedescendant={open && items[index] ? id + index : undefined}
      value={value.text} onFocus={e => { setOpen(true); e.target.select(); }} onBlur={() => setOpen(false)}
      onChange={e => { setOpen(true); onChange({ text: e.target.value }); }} onKeyDown={keyDown} />
    {open && (items.length > 0 || message) && <div className="station-options">
      <ul role="listbox" id={id + '-options'} aria-label={label}>
        {items.map((item, i) => <li key={item.code} id={id + i} role="option" aria-selected={index === i}
          onMouseDown={e => e.preventDefault()} onClick={() => select(item)}>
          {item.name} <strong>{item.code}</strong>
        </li>)}
      </ul>
      <span role="status">{message}</span>
    </div>}
  </div>;
}
