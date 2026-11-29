import http from 'node:http';
import crypto from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const issuer = 'https://auth.openai.com';
const resource = 'https://api.openai.com/v1';
const random = () => crypto.randomBytes(32).toString('base64url');
const cacheDir = path.join(process.env.LOCALAPPDATA || os.homedir(), 'ClaudeGptGateway');
const cachePath = path.join(cacheDir, 'session.dpapi');
const lockPath = path.join(cacheDir, 'session.lock');

// Tokens are encrypted by Windows for the current Windows user, never passed in
// command-line arguments. A single gateway owns the refresh token at a time.
export function cryptSession(value, decrypt = false) {
  if (process.platform !== 'win32') throw new Error('Persistent login currently supports Windows only');
  const operation = decrypt ? 'Unprotect' : 'Protect';
  const script = `Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($s); $v=[Security.Cryptography.ProtectedData]::${operation}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($v))`;
  const result = spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:Buffer.from(value).toString('base64'),encoding:'utf8',windowsHide:true,maxBuffer:1024*1024});
  if (result.status !== 0 || !result.stdout) throw new Error('Windows could not encrypt or decrypt the saved session');
  return Buffer.from(result.stdout.trim(),'base64');
}
function loadSession() {
  if (!fs.existsSync(cachePath)) return null;
  try { return JSON.parse(cryptSession(fs.readFileSync(cachePath),true).toString('utf8')); }
  catch { throw new Error('Cannot read saved session. Use --logout to remove it, then sign in again.'); }
}
function saveSession(session) {
  const encrypted = cryptSession(JSON.stringify(session));
  const temp = path.join(cacheDir, `session-${random()}.tmp`);
  try { fs.writeFileSync(temp,encrypted,{flag:'wx',mode:0o600}); fs.renameSync(temp,cachePath); }
  finally { try { fs.unlinkSync(temp); } catch {} }
}
function acquireLock() {
  fs.mkdirSync(cacheDir,{recursive:true,mode:0o700});
  const owner = `${process.pid}:${random()}`;
  for (let attempt=0; attempt<2; attempt++) {
    try {
      fs.writeFileSync(lockPath, owner, {flag:'wx',mode:0o600});
      process.on('exit',()=>{try { if (fs.readFileSync(lockPath,'utf8') === owner) fs.unlinkSync(lockPath); } catch {}});
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let alive = true;
      try { const pid = Number(fs.readFileSync(lockPath,'utf8').split(':')[0]); if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Invalid lock'); process.kill(pid,0); }
      catch (e) { if (e.code === 'ESRCH') alive = false; }
      if (alive) throw new Error('Another gateway is using the saved session. Stop it before starting another.');
      try { fs.unlinkSync(lockPath); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  }
  throw new Error('Could not lock the saved session');
}
export function logoutLocal() {
  acquireLock();
  try { fs.unlinkSync(cachePath); console.log('Saved local session deleted. Revoke access in ChatGPT Settings > Security and login if desired.'); }
  catch (e) { if (e.code === 'ENOENT') console.log('No saved local session.'); else throw e; }
}
async function token(form) {
  const res = await fetch(`${issuer}/api/accounts/oauth/token`, {method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(form)});
  if (!res.ok) throw new Error(`OAuth token request failed (${res.status})`);
  return res.json();
}
async function verifyId(jwt, client, nonce) {
  const parts = jwt.split('.'); if (parts.length !== 3) throw new Error('Invalid ID token');
  const head = JSON.parse(Buffer.from(parts[0], 'base64url')); const claims = JSON.parse(Buffer.from(parts[1], 'base64url'));
  if (head.alg !== 'RS256') throw new Error('Unsupported ID token signature algorithm');
  const res = await fetch(`${issuer}/.well-known/jwks.json`); if (!res.ok) throw new Error('Cannot fetch OpenAI signing keys');
  const jwks = await res.json(); const jwk = jwks.keys.find(k => k.kid === head.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
  if (!jwk || !crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({key:jwk,format:'jwk'}), Buffer.from(parts[2],'base64url'))) throw new Error('Invalid ID token signature');
  if (claims.iss !== issuer || !(Array.isArray(claims.aud) ? claims.aud.includes(client) : claims.aud === client) || claims.nonce !== nonce || !claims.sub || !Number.isFinite(claims.exp) || claims.exp <= Date.now()/1000 || !Number.isFinite(claims.iat) || claims.iat > Date.now()/1000 + 60) throw new Error('Invalid ID token claims');
}

export async function signIn() {
  const persistent = process.platform === 'win32';
  if (persistent) acquireLock();
  let saved = persistent ? loadSession() : null;
  if (saved && (!saved.client || !saved.credentials?.access_token || !saved.credentials?.refresh_token || !Number.isFinite(saved.expiry))) throw new Error('Saved session is incomplete; use --logout and sign in again.');
  if (saved) console.log('Using saved ChatGPT session (Windows protected storage).');
  if (!saved) saved = await firstSignIn();
  let { client, credentials, expiry } = saved, inflight;
  const getToken = async () => {
    if (Date.now() >= expiry - 60000) {
      inflight ||= (async () => { const next = await token({grant_type:'refresh_token',client_id:client,refresh_token:credentials.refresh_token,resource}); if (!next.access_token || !next.refresh_token || !Number.isFinite(next.expires_in)) throw new Error('Incomplete token refresh'); const updated = {...saved,credentials:{...credentials,...next},expiry:Date.now()+next.expires_in*1000}; if (persistent) saveSession(updated); saved=updated; credentials=updated.credentials; expiry=updated.expiry; })().finally(() => { inflight = null; });
      await inflight;
    }
    return credentials.access_token;
  };
  await getToken();
  return getToken;
}

async function firstSignIn() {
  const state = random(), nonce = random(), verifier = random();
  const server = http.createServer();
  await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  const redirect = `http://127.0.0.1:${server.address().port}/auth/callback`;
  const params = new URLSearchParams({client_id:'dynamic_agent_client',agent_name_hint:'Claude Gateway',ext_agent_host_id:`urn:uuid:${crypto.randomUUID()}`,response_type:'code',redirect_uri:redirect,scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',resource,state,nonce,code_challenge_method:'S256',code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url')});
  const url = `${issuer}/api/accounts/authorize?${params}`;
  console.log(`\nContinue with ChatGPT: open this URL and authorize plan usage:\n${url}\n`);
  if (process.platform === 'win32') execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],()=>{});
  const callback = await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(new Error('Login timed out')), 600000);
    server.on('request',(req,res) => {
      const u = new URL(req.url,redirect); if (u.pathname !== '/auth/callback') { res.writeHead(404).end(); return; }
      if (u.searchParams.get('state') !== state) { res.writeHead(400).end('Invalid state'); return; }
      clearTimeout(timeout); res.writeHead(200,{'content-type':'text/plain'}).end('You may return to the gateway terminal.');
      if (u.searchParams.get('error')) reject(new Error(`Login declined: ${u.searchParams.get('error')}`)); else resolve(u.searchParams);
    });
  }).finally(() => server.close());
  const client = callback.get('client_id'), code = callback.get('code');
  if (!client || client === 'dynamic_agent_client' || !code) throw new Error('Incomplete OAuth registration');
  const credentials = await token({grant_type:'authorization_code',client_id:client,code,code_verifier:verifier,redirect_uri:redirect,resource});
  if (!credentials.id_token || !credentials.access_token || !credentials.refresh_token || !Number.isFinite(credentials.expires_in) || !credentials.scope?.split(' ').includes('chatgpt.tokens.use.direct')) throw new Error('ChatGPT plan usage was not granted');
  await verifyId(credentials.id_token,client,nonce);
  const session = {client,credentials,expiry:Date.now() + credentials.expires_in * 1000};
  if (process.platform === 'win32') saveSession(session);
  return session;
}
