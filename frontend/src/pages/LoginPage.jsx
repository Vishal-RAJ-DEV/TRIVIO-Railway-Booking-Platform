import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';
import { authApi } from '../api/auth.api';
import { useToast } from '../components/ui/Toast';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import GoogleSignInButton from '../components/auth/GoogleSignInButton';

export default function LoginPage() {
  const [tab, setTab] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setUser = useAuthStore((s) => s.setUser);
  const showToast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regData, setRegData] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' });
  const [otp, setOtp] = useState('');
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (!resendIn) return;
    const timer = setTimeout(() => setResendIn(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const requestedRedirect = searchParams.get('redirect') || '/';
  const redirect = requestedRedirect.startsWith('/') && !requestedRedirect.startsWith('//') ? requestedRedirect : '/';

  const completeLogin = useCallback((user, message) => {
    setUser(user);
    showToast(message, 'success');
    navigate(redirect, { replace: true });
  }, [setUser, showToast, navigate, redirect]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await authApi.login(email.trim(), password);
      const user = response.loggedInUser || response.data?.user || response.data;
      if (!user?.id) throw new Error('Login succeeded but the user profile was not returned.');
      completeLogin(user, 'Welcome back to TRIVIO!');
    } catch (err) {
      setError(err.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(async (idToken) => {
    setError('');
    setLoading(true);
    try {
      const response = await authApi.googleAuth(idToken);
      const user = response.loggedInUser || response.data?.user || response.data;
      if (!user?.id) throw new Error('Google sign-in succeeded but the user profile was not returned.');
      completeLogin(user, 'Signed in with Google. Your journey starts here!');
    } finally {
      setLoading(false);
    }
  }, [completeLogin]);

  const handleGoogleError = useCallback((err) => {
    setError(err.message || 'Google sign-in failed. Please try email sign-in.');
  }, []);

  const handleRegister = async (event) => {
    event.preventDefault();
    setError('');
    if (regData.password !== regData.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await authApi.sendOtp({ ...regData, email: regData.email.trim() });
      showToast('Verification code sent to your email.', 'success');
      setOtp('');
      setResendIn(60);
      setTab('otp');
    } catch (err) {
      setError(err.message || 'Unable to start registration.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await authApi.verifyOtp(otp.trim());
      showToast('Your email is verified. Sign in to continue.', 'success');
      setEmail(regData.email);
      setPassword('');
      setOtp('');
      setTab('login');
    } catch (err) {
      setError(err.message || 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-shell">
      <div className="login-shell">
        <section className="login-story">
          <div className="login-story-content">
            <span className="eyebrow">TRIVIO · Journeys across India</span>
            <h1>Every journey begins with a first step.</h1>
            <p>Find your route, choose your seat and make room for the stories waiting at your next stop.</p>
          </div>
          <div className="login-story-foot">TRAVEL · EXPLORE · BELONG</div>
        </section>

        <section className="login-card">
          <div className="mb-6">
            <span className="eyebrow">{tab === 'register' ? 'Start your journey' : tab === 'otp' ? 'One last step' : 'Welcome aboard'}</span>
            <h2>{tab === 'login' ? 'Welcome back' : tab === 'register' ? 'Create your account' : 'Verify your email'}</h2>
            <p className="mt-2 text-sm text-gray-500">
              {tab === 'login' ? 'Sign in to continue your journey.' : tab === 'register' ? 'Join TRIVIO and plan your next trip.' : 'Enter the verification code sent to ' + regData.email + '.'}
            </p>
          </div>

          {tab !== 'otp' && (
            <div className="mb-6 flex rounded-xl bg-cream-100 p-1">
              <button type="button" onClick={() => { setTab('login'); setError(''); }} className={'flex-1 rounded-lg py-2.5 text-sm font-extrabold transition ' + (tab === 'login' ? 'bg-white text-primary-900 shadow-sm' : 'text-gray-500')}>Sign in</button>
              <button type="button" onClick={() => { setTab('register'); setError(''); }} className={'flex-1 rounded-lg py-2.5 text-sm font-extrabold transition ' + (tab === 'register' ? 'bg-white text-primary-900 shadow-sm' : 'text-gray-500')}>Create account</button>
            </div>
          )}

          {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          {tab === 'login' && (
            <>
              <div className="mb-5">
                <GoogleSignInButton onCredential={handleGoogleCredential} onError={handleGoogleError} disabled={loading} />
              </div>
              <div className="google-divider mb-5">or sign in with email</div>
              <form onSubmit={handleLogin} className="space-y-4">
                <Input label="Email address" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required disabled={loading} />
                <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required disabled={loading} />
                <Link className="block text-sm text-right font-semibold underline" to="/forgot-password">Forgot password?</Link>
                <Button type="submit" loading={loading} className="w-full py-3" disabled={loading}>Sign in to TRIVIO <span aria-hidden="true">→</span></Button>
              </form>
            </>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Input label="First name" autoComplete="given-name" value={regData.firstName} onChange={(event) => setRegData({ ...regData, firstName: event.target.value })} required disabled={loading} />
                <Input label="Last name" autoComplete="family-name" value={regData.lastName} onChange={(event) => setRegData({ ...regData, lastName: event.target.value })} required disabled={loading} />
              </div>
              <Input label="Email address" type="email" autoComplete="email" value={regData.email} onChange={(event) => setRegData({ ...regData, email: event.target.value })} required disabled={loading} />
              <Input label="Password" type="password" autoComplete="new-password" value={regData.password} onChange={(event) => setRegData({ ...regData, password: event.target.value })} required disabled={loading} />
              <Input label="Confirm password" type="password" autoComplete="new-password" value={regData.confirmPassword} onChange={(event) => setRegData({ ...regData, confirmPassword: event.target.value })} required disabled={loading} />
              <Button type="submit" loading={loading} className="w-full py-3">Send verification code</Button>
            </form>
          )}

          {tab === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <Input label="6-digit verification code" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" maxLength={6} required />
              <Button type="submit" loading={loading} className="w-full py-3">Verify email</Button>
              <button type="button" className="w-full text-sm font-bold disabled:opacity-60" onClick={handleRegister} disabled={loading || !!resendIn}>
                {resendIn ? 'Resend code in ' + resendIn + 's' : 'Resend code'}
              </button>
              <button type="button" onClick={() => { setTab('register'); setError(''); }} className="w-full py-2 text-sm font-bold text-accent-600 hover:text-accent-700">Back to registration</button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
