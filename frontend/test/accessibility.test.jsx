// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import Input from '../src/components/ui/Input';
import Select from '../src/components/ui/Select';
import Button from '../src/components/ui/Button';
import PaymentButton from '../src/components/booking/PaymentButton';

afterEach(() => { cleanup(); vi.useRealTimers(); });

it('preserves field hints and unique label associations as validation changes', () => {
  const view = error => <>
    <span id="hint">Enter a full name</span>
    <Input id="name" label="Passenger" error={error} aria-describedby="hint" />
    <Select label="Berth" error="Pick a berth" options={[]} />
  </>;
  const { rerender } = render(view('Required'));
  const field = screen.getByLabelText('Passenger');
  const select = screen.getByLabelText('Berth');
  expect(field.labels[0].htmlFor).toBe('name');
  expect(select.labels[0].htmlFor).toBe(select.id);
  expect(select.id).not.toBe(field.id);
  expect(field.getAttribute('aria-describedby')).toBe('hint name-error');
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(select.getAttribute('aria-describedby')).textContent).toBe('Pick a berth');
  rerender(view(null));
  expect(field.hasAttribute('aria-invalid')).toBe(false);
  expect(field.getAttribute('aria-describedby')).toBe('hint');
  expect(document.getElementById('name-error')).toBeNull();
});

it('keeps busy buttons disabled even with an explicit enabled prop', () => {
  render(<Button loading disabled={false}>Save</Button>);
  expect(screen.getByRole('button').disabled).toBe(true);
});

it('only announces the last minute and expiry while the visible clock ticks', () => {
  vi.useFakeTimers();
  const now = Date.now();
  const booking = { id: 'sample', serverTime: new Date(now).toISOString(),
    lockExpiresAt: new Date(now + 61000).toISOString() };
  render(<PaymentButton booking={booking} receivedAt={now} />);
  const timer = screen.getByRole('timer');
  const status = screen.getByRole('status');
  expect(timer.getAttribute('aria-live')).toBe('off');
  expect(status.textContent).toBe('');
  act(() => vi.advanceTimersByTime(1000));
  const warning = status.textContent;
  expect(warning).toMatch(/minute/);
  act(() => vi.advanceTimersByTime(1000));
  expect(timer.textContent).toMatch(/0:59/);
  expect(status.textContent).toBe(warning);
  act(() => vi.advanceTimersByTime(59000));
  expect(status.textContent).toMatch(/Hold ended/);
});
