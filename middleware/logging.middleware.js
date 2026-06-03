// Reusable logging helper for sending structured logs to the evaluator's /logs API.
// Usage:
// const { createLogger } = require('./middleware/logging.middleware');
// const logger = createLogger({ getToken: async () => process.env.LOG_AUTH_TOKEN });
// await logger.log('backend','error','handler','received string, expected bool');

const http = require('http');

const ALLOWED_STACKS = ['backend', 'frontend'];
const ALLOWED_LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'];
const ALLOWED_PACKAGES = [
	'cache','controller','cron_job','db','domain','handler','repository','route','service',
	'api','component','hook','page','state','style',
	'auth','config','middleware','utils'
];

function sanitizeMessage(message, secrets = []) {
	if (!message || typeof message !== 'string') return message;
	let s = message;
	// redact emails
	s = s.replace(/\S+@\S+\.[A-Za-z]+/g, '[REDACTED_EMAIL]');
	// redact jwt-like tokens
	s = s.replace(/[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+/g, '[REDACTED_TOKEN]');
	// redact UUIDs
	s = s.replace(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, '[REDACTED_ID]');
	// redact any provided secret strings
	secrets.forEach(secret => {
		if (!secret) return;
		const esc = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		s = s.replace(new RegExp(esc, 'g'), '[REDACTED_SECRET]');
	});
	return s;
}

function validateFields(stack, level, pkg) {
	if (!ALLOWED_STACKS.includes(stack)) throw new Error('invalid stack');
	if (!ALLOWED_LEVELS.includes(level)) throw new Error('invalid level');
	if (!ALLOWED_PACKAGES.includes(pkg)) throw new Error('invalid package');
}

function postLog(endpoint, token, body) {
	return new Promise((resolve, reject) => {
		try {
			const url = new URL(endpoint);
			const data = JSON.stringify(body);
			const headers = {
					'Content-Type': 'application/json',
					'Content-Length': Buffer.byteLength(data)
			};
			if (token) headers['Authorization'] = `Bearer ${token}`;

			const opts = {
				hostname: url.hostname,
				port: url.port || 80,
				path: url.pathname + (url.search || ''),
				method: 'POST',
				headers,
				timeout: 5000
			};

			const req = http.request(opts, (res) => {
				let resp = '';
				res.on('data', chunk => resp += chunk);
				res.on('end', () => {
					// attempt to parse JSON body
					let parsed = resp;
					try { parsed = JSON.parse(resp); } catch (e) { /* leave as string */ }
						// console log summary for backend visibility (redacted payload already passed in)
						try {
							console.log('[logger] sent log', { statusCode: res.statusCode, payload: body });
						} catch (e) {}
					// store into a global in-memory history for the demo (not for production)
					try {
						global.__LOG_HISTORY = global.__LOG_HISTORY || [];
						global.__LOG_HISTORY.push({ ts: Date.now(), payload: body, statusCode: res.statusCode, body: parsed });
						// keep it bounded
						if (global.__LOG_HISTORY.length > 200) global.__LOG_HISTORY.shift();
					} catch (e) {}
					resolve({ statusCode: res.statusCode, body: parsed });
				});
			});
			req.on('error', (err) => reject(err));
			req.write(data);
			req.end();
		} catch (err) {
			reject(err);
		}
	});
}

function createLogger(options = {}) {
	const endpoint = options.endpoint || 'http://4.224.186.213/evaluation-service/logs';
	const getToken = options.getToken || (async () => null);
	// secrets may be an array or an async function that returns an array
	const secretsOpt = options.secrets || [];

	async function resolveSecrets() {
		try {
			if (typeof secretsOpt === 'function') return await secretsOpt();
			return secretsOpt;
		} catch (e) {
			return [];
		}
	}

	return {
		async log(stack, level, pkg, message) {
			try {
				// normalize
				stack = String(stack).toLowerCase();
				level = String(level).toLowerCase();
				pkg = String(pkg).toLowerCase();

				validateFields(stack, level, pkg);

				const secrets = await resolveSecrets();

				// sanitize message to avoid leaking emails, tokens, secrets
				const safeMessage = sanitizeMessage(String(message), secrets);

				const token = await getToken();

				const payload = { stack, level, package: pkg, message: safeMessage };

				// Non-blocking: send but don't let failures crash the app
				if (!token) {
					console.warn('[logger] no bearer token available — log will be sent without Authorization header and likely rejected (401)');
				}
				postLog(endpoint, token, payload).catch(err => {
					console.warn('log send failed:', err && err.message ? err.message : err);
				});
			} catch (err) {
				console.warn('logger error:', err && err.message ? err.message : err);
			}
		},
		// logAndWait returns the evaluator response (useful for testing)
		async logAndWait(stack, level, pkg, message) {
			// similar to log but returns the postLog promise result
			stack = String(stack).toLowerCase();
			level = String(level).toLowerCase();
			pkg = String(pkg).toLowerCase();
			validateFields(stack, level, pkg);
			const secrets = await resolveSecrets();
			const safeMessage = sanitizeMessage(String(message), secrets);
			const token = await getToken();
			const payload = { stack, level, package: pkg, message: safeMessage };
			return postLog(endpoint, token, payload);
		}
	};
}

module.exports = { createLogger };

