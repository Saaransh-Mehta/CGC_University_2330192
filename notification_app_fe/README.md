Notification Frontend (Material UI demo)

This is a minimal React + Vite frontend using Material UI. It calls the local backend proxy at `http://localhost:4000` via the Vite dev server proxy.

Setup and run:

```bash
cd notification_app_fe
npm install
npm run dev
```

Open http://localhost:3000 in your browser. Start the backend (`notification_app_be`) first on port 4000.

Notes:

- The UI uses Material UI components for a professional look.
- Use the Register and Authenticate forms to call the backend proxy. If registration returns "email already exists", use the Auth form with your existing `clientID` and `clientSecret`.
