# TRIVIO Google Sign-In Setup

TRIVIO uses Google Identity Services in the React login screen. The browser obtains a Google ID token, sends it to the API Gateway, and the User Service verifies that token with Google's published keys and the configured OAuth Web Client ID. TRIVIO then issues its own access and refresh cookies.

## 1. Configure Google Cloud

1. Open the Google Cloud Console and select the project that owns your OAuth credentials.
2. Configure the OAuth consent screen and add the app's test users while the consent screen is in testing mode.
3. Create an OAuth 2.0 Client ID with application type **Web application**.
4. Add these origins under **Authorized JavaScript origins**:
   - `http://localhost:3000` for local development.
   - Your actual production frontend origin when deploying.
5. For the Google Identity Services popup flow, redirect URIs are not used by this implementation.

Keep the Web Client ID. Do not put a Google client secret in the frontend.

## 2. Configure both applications

Copy the examples into local environment files:

```bash
cp frontend/.env.example frontend/.env
cp user-service/.env.example user-service/.env
```

Set the same Google Web Client ID in both files:

```dotenv
# frontend/.env
VITE_GOOGLE_CLIENT_ID=your_google_oauth_web_client_id

# user-service/.env
GOOGLE_CLIENT_ID=your_google_oauth_web_client_id
```

Also make sure `api-gateway/.env` has `ALLOWED_ORIGINS=http://localhost:3000` during local development. The gateway forwards the browser's Origin header to the User Service, so include the same frontend origin in `user-service/.env` under `ALLOWED_ORIGINS` as well. Add your deployed frontend origin to both lists in production.

## 3. Restart and test

Vite reads `VITE_*` environment variables at startup, so restart the frontend after changing `frontend/.env`. Restart the User Service after changing its environment file.

Test in this order:

1. Open `http://localhost:3000/login` and confirm the official Google button renders.
2. Complete sign-in with a Google account whose email is verified.
3. Confirm the response sets TRIVIO's `accessToken` and `refreshToken` cookies.
4. Open a protected page or refresh the browser; the User Profile endpoint should restore the session.
5. Sign out and confirm the refresh session is revoked and cookies are cleared.

## 4. Important notes

- The Google Web Client ID is intentionally present in the frontend build; it is an identifier, not a secret.
- The backend verifies the Google ID token and requires a verified email before creating or linking an account.
- Google owns the styling and trademark treatment inside its rendered sign-in button. TRIVIO styles the surrounding panel to match its navy, cream and orange theme.
- A successful local code path still requires a real Google Cloud Client ID, a configured consent screen, a reachable API Gateway, and running User Service dependencies.
