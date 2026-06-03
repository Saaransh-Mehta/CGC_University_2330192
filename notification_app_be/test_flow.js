const http = require('http');

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(url);
      const data = JSON.stringify(body || {});
      const opts = {
        hostname: u.hostname,
        port: u.port || 80,
        path: u.pathname + (u.search || ''),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data)
        }
      };
      const req = http.request(opts, (res) => {
        let resp = '';
        res.on('data', c => resp += c);
        res.on('end', () => { try { resolve({ statusCode: res.statusCode, body: JSON.parse(resp) }); } catch(e) { resolve({ statusCode: res.statusCode, body: resp }); } });
      });
      req.on('error', reject);
      req.write(data);
      req.end();
    } catch (err) { reject(err); }
  });
}

async function run() {
  try {
    console.log('1) Registering via local backend...');
    const reg = await postJson('http://localhost:4000/register', {
      email: 'saaransh1621m@gmail.com',
      name: 'Saaransh Mehta',
      mobileNo: '9999999999',
      githubUsername: 'Saaransh-Mehta',
      rollNo: '2330192',
      accessCode: 'nwwsKx'
    });
    console.log('register response:', reg.statusCode, reg.body);

    console.log('2) Requesting auth token...');
    // choose client credentials: from registration response or from env fallback
    const clientID = (reg && reg.body && reg.body.clientID) ? reg.body.clientID : process.env.CLIENT_ID;
    const clientSecret = (reg && reg.body && reg.body.clientSecret) ? reg.body.clientSecret : process.env.CLIENT_SECRET;
    console.log('using clientID:', clientID ? 'present' : 'none', 'clientSecret:', clientSecret ? 'present' : 'none');
    const auth = await postJson('http://localhost:4000/auth', {
      email: 'saaransh1621m@gmail.com',
      name: 'Saaransh Mehta',
      rollNo: '2330192',
      accessCode: 'nwwsKx',
      clientID: clientID,
      clientSecret: clientSecret
    });
    console.log('auth response status:', auth.statusCode, auth.body);

    console.log('3) Triggering a test log via local backend...');
    const log = await postJson('http://localhost:4000/trigger-log', { stack: 'backend', level: 'info', 'package': 'handler', message: 'test log from local flow' });
    console.log('trigger-log response:', log.statusCode, log.body);
  } catch (err) { console.error('flow error', err); }
}

run();
