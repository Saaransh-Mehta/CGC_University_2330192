const express = require('express');
const http = require('http');
const { createLogger } = require('../middleware/logging.middleware');

const app = express();
app.use(express.json());

// in-memory store for demo (do NOT commit secrets in repo)
const tokenStore = { clientID: null, clientSecret: null, accessToken: null };

const logger = createLogger({
  getToken: async () => tokenStore.accessToken,
  // provide a function so the logger can read the latest secret at send time
  secrets: async () => [tokenStore.clientSecret].filter(Boolean)
});

function forwardPost(fullUrl, body) {
  return new Promise((resolve, reject) => {
    try {
      const url = new URL(fullUrl);
      const data = JSON.stringify(body || {});
      const opts = {
        hostname: url.hostname,
        port: url.port || 80,
        path: url.pathname + (url.search || ''),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data)
        }
      };

      const req = http.request(opts, (res) => {
        let resp = '';
        res.on('data', chunk => resp += chunk);
        res.on('end', () => {
          try { resolve({ statusCode: res.statusCode, body: JSON.parse(resp) }); }
          catch (e) { resolve({ statusCode: res.statusCode, body: resp }); }
        });
      });
      req.on('error', reject);
      req.write(data);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

// Proxy registration to evaluator and store returned client credentials
app.post('/register', async (req, res) => {
  try {
    // Forward to evaluator registration
    const target = 'http://4.224.186.213/evaluation-service/register';
    const resp = await forwardPost(target, req.body);

    // store clientID/clientSecret if present in response body
    if (resp && resp.body && typeof resp.body === 'object') {
      tokenStore.clientID = resp.body.clientID || tokenStore.clientID;
      tokenStore.clientSecret = resp.body.clientSecret || tokenStore.clientSecret;
    }

    // log a generic event (avoid sensitive details)
    await logger.log('backend','info','handler','registration_received');

    res.status(resp.statusCode || 200).json(resp.body || {});
  } catch (err) {
    await logger.log('backend','error','handler','registration_proxy_failed');
    res.status(500).json({ error: String(err) });
  }
});

// Proxy auth to evaluator and store token
app.post('/auth', async (req, res) => {
  try {
    // if clientID/clientSecret are supplied in request, store them for future use
    if (req.body && req.body.clientID) tokenStore.clientID = req.body.clientID;
    if (req.body && req.body.clientSecret) tokenStore.clientSecret = req.body.clientSecret;

    const target = 'http://4.224.186.213/evaluation-service/auth';
    // Basic validation to help surface schema mismatches early
    const required = ['email','name','rollNo','accessCode','clientID','clientSecret'];
    const missing = required.filter(k => !req.body || req.body[k] === undefined || req.body[k] === '');
    if (missing.length) {
      return res.status(400).json({ message: 'missing_fields', missing });
    }

    // Masked debug log (do not print clientSecret)
    try {
      const masked = { ...req.body, clientSecret: req.body.clientSecret ? '***REDACTED***' : undefined };
      console.log('[auth] forwarding auth request', JSON.stringify(masked));
    } catch (e) {}

    const resp = await forwardPost(target, req.body);

    if (resp && resp.body && resp.body.access_token) {
      tokenStore.accessToken = resp.body.access_token;
    }

    // If evaluator also echoed clientID/clientSecret in response, store them too
    if (resp && resp.body && typeof resp.body === 'object') {
      tokenStore.clientID = resp.body.clientID || tokenStore.clientID;
      tokenStore.clientSecret = resp.body.clientSecret || tokenStore.clientSecret;
    }

    await logger.log('backend','info','auth','auth_token_obtained');

    res.status(resp.statusCode || 200).json(resp.body || {});
  } catch (err) {
    await logger.log('backend','error','auth','auth_proxy_failed');
    res.status(500).json({ error: String(err) });
  }
});

// expose a small status endpoint (masks secrets)
app.get('/status', (req, res) => {
  res.json({
    clientID: tokenStore.clientID ? tokenStore.clientID : null,
    hasClientSecret: !!tokenStore.clientSecret,
    hasAccessToken: !!tokenStore.accessToken
  });
});

// expose recent logs captured by the logging middleware for demo/verification
app.get('/logs-history', (req, res) => {
  const h = global.__LOG_HISTORY || [];
  // return most recent first
  const recent = h.slice().reverse().slice(0, 100);
  res.json(recent);
});

// Debug endpoint: decode stored JWT access token (no verification) and return claims
app.get('/whoami', (req, res) => {
  const token = tokenStore.accessToken;
  if (!token) return res.status(400).json({ error: 'no access token stored' });
  try {
    const parts = token.split('.');
    if (parts.length < 2) return res.status(400).json({ error: 'invalid token format' });
    const payloadB64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payloadB64 + '='.repeat((4 - payloadB64.length % 4) % 4);
    const buf = Buffer.from(padded, 'base64');
    const payload = JSON.parse(buf.toString('utf8'));
    return res.json({ payload });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// Proxy notifications GET to evaluator, forwarding query params and Authorization
app.get('/notifications', async (req, res) => {
  try {
    const token = tokenStore.accessToken;
    if (!token) return res.status(401).json({ error: 'no access token stored' });

    const base = 'http://4.224.186.213/evaluation-service/notifications';
    const url = new URL(base);
    // forward allowed query params: limit, page, notification_type
    ['limit','page','notification_type'].forEach(p => {
      if (req.query[p]) url.searchParams.set(p, req.query[p]);
    });

    // make GET request
    const opts = {
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname + (url.search || ''),
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    };

    const r = http.request(opts, (resp) => {
      let body = '';
      resp.on('data', c => body += c);
      resp.on('end', () => {
        try { const parsed = JSON.parse(body); res.status(resp.statusCode).json(parsed); }
        catch (e) { res.status(resp.statusCode).send(body); }
      });
    });
    r.on('error', err => res.status(500).json({ error: String(err) }));
    r.end();
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// Trigger a structured log via logger (useful to verify /logs flow)
app.post('/trigger-log', async (req, res) => {
  const { stack, level, package: pkg, message } = req.body || {};
  try {
    // Use logAndWait to get the evaluator response and return it for verification
    const result = await logger.logAndWait(stack || 'backend', level || 'info', pkg || 'handler', message || 'manual trigger');
    // result includes statusCode and body
    res.status(200).json({ message: 'log sent', remoteStatus: result.statusCode, remoteBody: result.body });
  } catch (err) {
    await logger.log('backend','error','handler','trigger_log_failed');
    res.status(500).json({ error: String(err) });
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Backend demo server listening on ${PORT}`));
