# Notification Backend (demo)

Simple Express demo that proxies registration and auth to the evaluator's test server and integrates the shared logging middleware.

Run:

```bash
cd notification_app_be
npm install
npm start
```

Notes:

- This demo stores credentials **in-memory** for simplicity. Do not commit secrets.
- Set `PORT` env var to change the listen port.
