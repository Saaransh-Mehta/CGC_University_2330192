import React, { useState, useEffect } from 'react'
import Container from '@mui/material/Container'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Grid from '@mui/material/Grid'
import Paper from '@mui/material/Paper'
import Alert from '@mui/material/Alert'

export default function App() {
  const [reg, setReg] = useState({ email: '', name: '', mobileNo: '', githubUsername: '', rollNo: '', accessCode: '' })
  const [auth, setAuth] = useState({ email: '', name: '', rollNo: '', accessCode: '', clientID: '', clientSecret: '' })
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const [logs, setLogs] = useState([])
  const [notifications, setNotifications] = useState([])
  const [notifOpts, setNotifOpts] = useState({ limit: 10, page: 1, notification_type: '' })
  const [topN, setTopN] = useState(10)

  // read status stored in localStorage to simulate mark-read
  function getReadSet() {
    try { return new Set(JSON.parse(localStorage.getItem('read_notifications')||'[]')); } catch { return new Set(); }
  }
  function saveReadSet(set) { localStorage.setItem('read_notifications', JSON.stringify(Array.from(set))); }

  function markRead(id) {
    const s = getReadSet();
    s.add(id);
    saveReadSet(s);
    // update UI
    setNotifications(n => n.map(x => x.ID === id ? { ...x, isReadLocal: true } : x));
  }

  function markUnread(id) {
    const s = getReadSet();
    s.delete(id);
    saveReadSet(s);
    setNotifications(n => n.map(x => x.ID === id ? { ...x, isReadLocal: false } : x));
  }

  // compute priority score
  function scoreNotification(n) {
    const typeWeight = { 'Placement': 3, 'Result': 2, 'Event': 1 };
    const base = typeWeight[n.Type] || 0;
    const created = new Date(n.Timestamp).getTime() || 0;
    const ageHours = (Date.now() - created) / (1000*60*60);
    const recency = Math.max(0, 24 - ageHours) / 24; // recent within 24h gets more
    return base * 10 + recency * 5; // weighted score
  }

  async function fetchNotifications() {
    setBusy(true); setOut('fetching notifications...')
    try {
      const qp = new URLSearchParams();
      if (notifOpts.limit) qp.set('limit', notifOpts.limit);
      if (notifOpts.page) qp.set('page', notifOpts.page);
      if (notifOpts.notification_type) qp.set('notification_type', notifOpts.notification_type);
      const j = await safeFetch('/notifications?' + qp.toString());
      // evaluator returns { notifications: [...] }
      const list = Array.isArray(j.notifications) ? j.notifications : (Array.isArray(j) ? j : []);
      // attach local read flags from storage
      const readSet = getReadSet();
      const enriched = list.map(n => ({ ...n, isReadLocal: readSet.has(n.ID) }));
      setNotifications(enriched);
      setOut('fetched ' + enriched.length + ' notifications')
    } catch (err) { setOut(String(err)) }
    setBusy(false)
  }

  // poll /status every 5 seconds to auto-fill and show token presence
  // safe fetch that returns parsed JSON when possible, otherwise returns text
  async function safeFetch(url, opts) {
    const res = await fetch(url, opts);
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    if (ct.includes('application/json')) {
      try { return JSON.parse(text); } catch (e) { return text; }
    }
    // not JSON -- return raw text so UI can show helpful error HTML/text
    return text;
  }

  useEffect(() => {
    let mounted = true
    async function fetchStatus() {
      try {
        const j = await safeFetch('/status')
        if (!mounted) return
        setStatus(j)
        // auto-fill clientID if returned
        if (j && j.clientID && !auth.clientID) setAuth(a=>({ ...a, clientID: j.clientID }))
      } catch (err) {
        // ignore
      }
    }
    fetchStatus()
    const id = setInterval(fetchStatus, 5000)
    return () => { mounted = false; clearInterval(id) }
  }, [])

  // poll logs history
  useEffect(() => {
    let mounted = true
    async function fetchLogs() {
      try {
        const j = await safeFetch('/logs-history')
        if (!mounted) return
        // ensure logs is an array for safe rendering
        if (Array.isArray(j)) setLogs(j)
        else if (j && Array.isArray(j.logs)) setLogs(j.logs)
        else if (j && Array.isArray(j.history)) setLogs(j.history)
        else setLogs([])
      } catch (e) {}
    }
    fetchLogs()
    const id = setInterval(fetchLogs, 3000)
    return () => { mounted = false; clearInterval(id) }
  }, [])

  async function post(path, body) {
    const resText = await safeFetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return resText;
  }

  const submitRegister = async (e) => {
    e && e.preventDefault()
    setBusy(true); setOut('Registering...')
    try {
      const r = await post('/register', reg)
      setOut(r)
    } catch (err) { setOut({ error: String(err) }) }
    setBusy(false)
  }

  const submitAuth = async (e) => {
    e && e.preventDefault()
    setBusy(true); setOut('Authenticating...')
    try {
      const r = await post('/auth', auth)
      setOut(r)
    } catch (err) { setOut({ error: String(err) }) }
    setBusy(false)
  }

  const triggerLog = async () => {
    setBusy(true); setOut('Triggering log...')
    try {
      const r = await post('/trigger-log', { stack: 'frontend', level: 'info', package: 'page', message: 'frontend user action' })
      setOut(r)
    } catch (err) { setOut({ error: String(err) }) }
    setBusy(false)
  }

  return (
    <Container maxWidth="md" sx={{ mt: 4 }}>
      <Paper sx={{ p: 3 }} elevation={6}>
        <Typography variant="h4" gutterBottom>Notification App — Demo</Typography>
        <Typography color="text.secondary" sx={{ mb: 2 }}>Professional demo UI using Material UI. Backend proxy must run on <strong>http://localhost:4000</strong>.</Typography>

        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <Box component="form" onSubmit={submitRegister} noValidate>
              <Typography variant="h6">Register</Typography>
              <TextField fullWidth label="Email" margin="normal" value={reg.email} onChange={e=>setReg({...reg,email:e.target.value})} />
              <TextField fullWidth label="Name" margin="normal" value={reg.name} onChange={e=>setReg({...reg,name:e.target.value})} />
              <TextField fullWidth label="Mobile No" margin="normal" value={reg.mobileNo} onChange={e=>setReg({...reg,mobileNo:e.target.value})} />
              <TextField fullWidth label="GitHub Username" margin="normal" value={reg.githubUsername} onChange={e=>setReg({...reg,githubUsername:e.target.value})} />
              <TextField fullWidth label="Roll No" margin="normal" value={reg.rollNo} onChange={e=>setReg({...reg,rollNo:e.target.value})} />
              <TextField fullWidth label="Access Code" margin="normal" value={reg.accessCode} onChange={e=>setReg({...reg,accessCode:e.target.value})} />
              <Button sx={{ mt: 1 }} variant="contained" color="primary" type="submit" disabled={busy}>Register</Button>
            </Box>
          </Grid>

          <Grid item xs={12} md={6}>
            <Box component="form" onSubmit={submitAuth} noValidate>
              <Typography variant="h6">Authenticate</Typography>
              <TextField fullWidth label="Email" margin="normal" value={auth.email} onChange={e=>setAuth({...auth,email:e.target.value})} />
              <TextField fullWidth label="Name" margin="normal" value={auth.name} onChange={e=>setAuth({...auth,name:e.target.value})} />
              <TextField fullWidth label="Roll No" margin="normal" value={auth.rollNo} onChange={e=>setAuth({...auth,rollNo:e.target.value})} />
              <TextField fullWidth label="Access Code" margin="normal" value={auth.accessCode} onChange={e=>setAuth({...auth,accessCode:e.target.value})} />
              <TextField fullWidth label="Client ID" margin="normal" value={auth.clientID} onChange={e=>setAuth({...auth,clientID:e.target.value})} />
              <TextField fullWidth label="Client Secret" margin="normal" value={auth.clientSecret} onChange={e=>setAuth({...auth,clientSecret:e.target.value})} />
              <Button sx={{ mt: 1 }} variant="outlined" color="primary" type="submit" disabled={busy}>Get Token</Button>
            </Box>
          </Grid>

          <Grid item xs={12}>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
              <Button variant="contained" color="secondary" onClick={triggerLog} disabled={busy}>Trigger Frontend Log</Button>
              <Button variant="text" onClick={()=>{ setOut(null) }}>Clear</Button>
            </Box>
          </Grid>

          <Grid item xs={12} md={6}>
            <Typography variant="h6">Status</Typography>
            {status ? (
              <Box sx={{ mt:1 }}>
                <Alert severity={status.hasAccessToken ? 'success' : 'warning'}>
                  hasAccessToken: {status.hasAccessToken ? 'true' : 'false'}
                </Alert>
                <Paper sx={{ p:2, mt:1 }}>
                  <strong>clientID:</strong> {status.clientID || 'not set'}<br/>
                  <strong>hasClientSecret:</strong> {status.hasClientSecret ? 'true' : 'false'}
                </Paper>
              </Box>
            ) : (
              <Alert severity="info">Loading status...</Alert>
            )}
          </Grid>

          <Grid item xs={12} md={6}>
            <Typography variant="h6">Output</Typography>
            {out ? (
              typeof out === 'string' ? <Alert severity="info">{out}</Alert> : <Paper sx={{ p:2, mt:1, whiteSpace:'pre-wrap', fontFamily:'monospace' }}>{JSON.stringify(out, null, 2)}</Paper>
            ) : (
              <Alert severity="info">No output yet</Alert>
            )}
          </Grid>

          <Grid item xs={12}>
            <Typography variant="h6">Recent Logs (latest first)</Typography>
            <Paper sx={{ p:2, mt:1, maxHeight: 300, overflow: 'auto' }}>
              {(Array.isArray(logs) && logs.length === 0) ? <Typography color="text.secondary">No logs yet</Typography> : (
                (Array.isArray(logs) ? logs : []).map((l, i) => (
                  <Box key={i} sx={{ mb:1, borderBottom: '1px solid #eee', pb:1 }}>
                    <Typography variant="caption">{new Date(l.ts).toLocaleString()} • status: {l.statusCode}</Typography>
                    <Typography sx={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>{JSON.stringify(l.payload)}</Typography>
                    <Typography sx={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>{JSON.stringify(l.body)}</Typography>
                  </Box>
                ))
              )}
            </Paper>
          </Grid>

          <Grid item xs={12}>
            <Typography variant="h5">Notifications</Typography>
            <Paper sx={{ p:2, mt:1 }}>
              <Box sx={{ display:'flex', gap:2, alignItems:'center', mb:2 }}>
                <TextField label="Limit" type="number" value={notifOpts.limit} onChange={e=>setNotifOpts(o=>({...o,limit: e.target.value}))} size="small" />
                <TextField label="Page" type="number" value={notifOpts.page} onChange={e=>setNotifOpts(o=>({...o,page: e.target.value}))} size="small" />
                <TextField label="Type (Event/Result/Placement)" value={notifOpts.notification_type} onChange={e=>setNotifOpts(o=>({...o,notification_type: e.target.value}))} size="small" />
                <Button variant="contained" onClick={fetchNotifications} disabled={busy}>Fetch</Button>
                <TextField label="Top N" type="number" value={topN} onChange={e=>setTopN(Number(e.target.value))} size="small" sx={{width:100}} />
              </Box>

              <Typography variant="subtitle1">Unread count: {notifications.filter(n=>!n.isReadLocal).length}</Typography>

              <Box sx={{ mt:2 }}>
                {notifications.length===0 ? <Typography color="text.secondary">No notifications loaded</Typography> : (
                  // sort by priority score
                  notifications
                    .map(n=>({...n, __score: scoreNotification(n)}))
                    .sort((a,b)=>b.__score - a.__score)
                    .slice(0, topN)
                    .map(n => (
                      <Paper key={n.ID} sx={{ p:2, mb:1, bgcolor: n.isReadLocal ? '#fafafa' : '#fffbe6' }}>
                        <Box sx={{ display:'flex', justifyContent:'space-between' }}>
                          <Box>
                            <Typography variant="subtitle2">{n.Type} • {new Date(n.Timestamp).toLocaleString()}</Typography>
                            <Typography sx={{ fontFamily:'monospace' }}>{n.Message}</Typography>
                          </Box>
                          <Box sx={{ textAlign:'right' }}>
                            <Typography>Score: {n.__score.toFixed(2)}</Typography>
                            {n.isReadLocal ? (
                              <Button size="small" onClick={()=>markUnread(n.ID)}>Mark Unread</Button>
                            ) : (
                              <Button size="small" onClick={()=>markRead(n.ID)}>Mark Read</Button>
                            )}
                          </Box>
                        </Box>
                      </Paper>
                    ))
                )}
              </Box>
            </Paper>
          </Grid>
        </Grid>
      </Paper>
    </Container>
  )
}
