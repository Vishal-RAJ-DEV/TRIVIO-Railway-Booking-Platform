import { useEffect, useRef, useState } from 'react';

export default function GoogleSignInButton({ onCredential, onError, disabled = false }) {
  const containerRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const [status, setStatus] = useState('loading');
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  }, [onCredential, onError]);

  useEffect(() => {
    if (!clientId) {
      setStatus('unconfigured');
      return undefined;
    }

    let disposed = false;
    let script = document.querySelector('script[data-google-identity]');
    let loadHandler;
    let errorHandler;

    const renderGoogleButton = () => {
      if (disposed || !containerRef.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (disposed) return;
          if (!response?.credential) {
            onErrorRef.current?.(new Error('Google did not return an identity credential.'));
            return;
          }
          setStatus('working');
          try {
            await onCredentialRef.current(response.credential);
          } catch (error) {
            onErrorRef.current?.(error);
          } finally {
            if (!disposed) setStatus('ready');
          }
        },
        cancel_on_tap_outside: true,
      });
      containerRef.current.replaceChildren();
      window.google.accounts.id.renderButton(containerRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        width: Math.min(containerRef.current.clientWidth || 340, 360),
      });
      setStatus('ready');
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
    } else {
      loadHandler = renderGoogleButton;
      errorHandler = () => {
        if (!disposed) {
          setStatus('error');
          onErrorRef.current?.(new Error('Google sign-in could not be loaded. Check your network connection.'));
        }
      };

      if (!script) {
        script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset.googleIdentity = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', loadHandler, { once: true });
      script.addEventListener('error', errorHandler, { once: true });
      if (script.dataset.loaded === 'true') renderGoogleButton();
      script.addEventListener('load', () => { script.dataset.loaded = 'true'; }, { once: true });
    }

    return () => {
      disposed = true;
      if (script && loadHandler) script.removeEventListener('load', loadHandler);
      if (script && errorHandler) script.removeEventListener('error', errorHandler);
      if (containerRef.current) containerRef.current.replaceChildren();
    };
  }, [clientId]);

  if (!clientId) {
    return <p className="google-setup-hint">Google sign-in is not configured yet. Add <code>VITE_GOOGLE_CLIENT_ID</code> to the frontend environment to enable it.</p>;
  }
  if (status === 'error') {
    return <p className="google-setup-hint">Google sign-in is temporarily unavailable. You can still sign in with email.</p>;
  }

  return (
    <div className={disabled || status === 'working' ? 'pointer-events-none opacity-60' : ''}>
      <div ref={containerRef} className="google-button-wrap" aria-label="Continue with Google" />
      {status === 'loading' && <p className="mt-1 text-center text-[0.68rem] text-gray-400">Loading Google sign-in…</p>}
      {status === 'working' && <p className="mt-1 text-center text-[0.68rem] text-gray-400">Signing in with Google…</p>}
    </div>
  );
}
