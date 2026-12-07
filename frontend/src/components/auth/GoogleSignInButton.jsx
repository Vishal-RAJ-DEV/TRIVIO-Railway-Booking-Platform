import { useEffect, useRef, useState } from 'react';

let googleIdentityScriptPromise;

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (googleIdentityScriptPromise) return googleIdentityScriptPromise;

  googleIdentityScriptPromise = new Promise((resolve, reject) => {
    let script = document.querySelector('script[data-google-identity]');

    const handleLoad = () => {
      if (script) script.dataset.loaded = 'true';
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
      } else {
        if (script?.parentNode) script.remove();
        reject(new Error('Google sign-in loaded without its identity API.'));
      }
    };

    const handleError = () => {
      if (script?.parentNode) script.remove();
      reject(new Error('Google sign-in could not be loaded. Check your network connection.'));
    };

    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = 'true';
      script.addEventListener('load', handleLoad, { once: true });
      script.addEventListener('error', handleError, { once: true });
      document.head.appendChild(script);
      return;
    }

    if (script.dataset.loaded === 'true') {
      handleLoad();
      return;
    }

    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });
  }).catch((error) => {
    googleIdentityScriptPromise = null;
    throw error;
  });

  return googleIdentityScriptPromise;
}

export default function GoogleSignInButton({ onCredential, onError, disabled = false }) {
  const containerRef = useRef(null);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);
  const processingRef = useRef(false);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  }, [onCredential, onError]);

  useEffect(() => {
    if (!clientId) {
      setStatus('unconfigured');
      return undefined;
    }

    let active = true;
    setStatus('loading');

    loadGoogleIdentityScript()
      .then((googleId) => {
        if (!active || !containerRef.current) return;

        googleId.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!active || processingRef.current) return;
            if (!response?.credential) {
              onErrorRef.current?.(new Error('Google did not return an identity credential.'));
              return;
            }

            processingRef.current = true;
            setStatus('working');
            try {
              await onCredentialRef.current(response.credential);
            } catch (error) {
              onErrorRef.current?.(error);
            } finally {
              processingRef.current = false;
              if (active) setStatus('ready');
            }
          },
          context: 'signin',
          ux_mode: 'popup',
          cancel_on_tap_outside: true,
        });

        const width = Math.min(360, Math.max(200, Math.floor(containerRef.current.getBoundingClientRect().width)));
        containerRef.current.replaceChildren();
        googleId.renderButton(containerRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          logo_alignment: 'left',
          width,
        });
        setStatus('ready');
      })
      .catch((error) => {
        if (!active) return;
        setStatus('error');
        onErrorRef.current?.(error);
      });

    return () => {
      active = false;
      if (containerRef.current) containerRef.current.replaceChildren();
    };
  }, [clientId, attempt]);

  if (!clientId) {
    return (
      <div className="google-auth-unconfigured" role="status">
        <span className="google-auth-mark" aria-hidden="true">G</span>
        <div>
          <p className="google-auth-message">Google sign-in needs configuration</p>
          <p className="google-auth-caption">Set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>frontend/.env</code> to enable it. Email sign-in is still available.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="google-auth-panel">
      <div className="google-auth-copy">
        <span className="google-auth-mark" aria-hidden="true">G</span>
        <div>
          <p className="google-auth-message">Continue with Google</p>
          <p className="google-auth-caption">Sign in securely with your Google account</p>
        </div>
      </div>

      <div className={disabled || status === 'working' || status === 'loading' ? 'google-auth-button is-disabled' : 'google-auth-button'}>
        <div ref={containerRef} className="google-button-wrap" aria-label="Continue with Google" />
      </div>

      {status === 'loading' && <p className="google-auth-status" role="status">Loading Google sign-in…</p>}
      {status === 'working' && <p className="google-auth-status" role="status">Verifying your Google account…</p>}
      {status === 'error' && (
        <div className="google-auth-error" role="alert">
          <span>Google sign-in could not be loaded.</span>
          <button type="button" onClick={() => { processingRef.current = false; setAttempt((value) => value + 1); }}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
