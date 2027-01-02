import { useState } from 'react';
import { Link } from 'react-router-dom';
import { accountApi } from '../api/account.api';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (!step) await accountApi.request(fields.email);
      else await accountApi.reset(fields);
      setStep(step + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="page-shell px-4 py-12">
    <section className="card mx-auto max-w-md">
      <span className="eyebrow">Account recovery</span>
      <h1 className="section-heading my-4">{['Forgot password?', 'Check your email', 'Password updated'][step]}</h1>
      {step < 2 && <form key={step} onSubmit={submit} className="space-y-4">
        {!step ? <Input label="Account email" name="email" type="email" autoComplete="email" required /> : <>
          <p>If your verified account uses a password, we sent a six-digit code. For Google-only accounts, sign in with Google.</p>
          <Input label="Verification code" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required />
          <Input label="New password · 10 characters minimum" name="password" type="password" autoComplete="new-password" minLength={10} required />
        </>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <Button loading={busy}>{step ? 'Reset password' : 'Send verification code'}</Button>
        {!!step && <button type="button" className="ml-3 underline" disabled={busy} onClick={() => { setStep(0); setError(''); }}>Start over</button>}
      </form>}
      <Link to="/login" className="inline-block mt-5 font-bold underline">Back to sign in</Link>
    </section>
  </div>;
}
