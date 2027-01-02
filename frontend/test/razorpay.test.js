// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { loadRazorpayScript } from '../src/utils/razorpay';

const sdk = () => document.querySelector('script[data-razorpay-sdk]');

afterEach(() => {
  vi.useRealTimers();
  sdk()?.remove();
  delete window.Razorpay;
});

it('shares a pending script and allows a fresh checkout after timeout', async () => {
  vi.useFakeTimers();
  const first = loadRazorpayScript();
  expect(loadRazorpayScript()).toBe(first);
  const rejected = expect(first).rejects.toThrow(/try again/);
  vi.advanceTimersByTime(20000);
  await rejected;
  expect(sdk()).toBeNull();
  const retry = loadRazorpayScript();
  window.Razorpay = vi.fn();
  sdk().dispatchEvent(new Event('load'));
  await expect(retry).resolves.toBe(true);
});

it.each(['error', 'load'])('clears an unusable existing script on %s', async event => {
  const existing = document.createElement('script');
  existing.dataset.razorpaySdk = 'true';
  document.body.appendChild(existing);
  const pending = loadRazorpayScript();
  existing.dispatchEvent(new Event(event));
  await expect(pending).rejects.toThrow(/try again/);
  expect(sdk()).toBeNull();
});
