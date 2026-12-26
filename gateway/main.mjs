import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { signIn, logoutLocal } from './auth.mjs';
import { DEFAULT_EFFORT, toResponses, toAnthropic, anthropicEvents } from './convert.mjs';
import { loadModels } from './models.mjs';

if (process.argv.includes('--logout')) { logoutLocal(); process.exit(0); }
const getToken = await signIn();
const {model, settings} = await loadModels(await getToken(), process.env.GPT_MODEL).catch(error => {
  console.error('Cannot load ChatGPT models:', error.message);
  process.exit(1);
});
const secret = crypto.randomBytes(32).toString('hex');
const requestedPort = Number(process.env.GATEWAY_PORT || 0);
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) throw new Error('Invalid GATEWAY_PORT');

async function complete(body) {
  if (!settings.availableModels.includes(body.model)) throw new Error('Choose a listed ChatGPT model in /model.');
  const response = await fetch('https://api.openai.com/v1/responses', {method:'POST', headers:{authorization:`Bearer ${await getToken()}`,'content-type':'application/json'},body:JSON.stringify(toResponses(body,body.model))});
  if (!response.ok) { const err = await response.text(); throw Object.assign(new Error(`OpenAI (${response.status}): ${err.slice(0,2000)}`),{status:response.status}); }
  let buffer = '', completed;
  const decoder = new TextDecoder();
  function event(raw) {
    const data = raw.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') return;
    const obj = JSON.parse(data);
    if (obj.type === 'response.completed') completed = obj.response;
    if (obj.type === 'response.failed' || obj.type === 'response.incomplete' || obj.type === 'error') throw new Error(`OpenAI ${obj.type}: ${JSON.stringify(obj.response?.error || obj.response?.incomplete_details || obj.error || {})}`);
  }
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk,{stream:true});
    let match; while ((match = /\r?\n\r?\n/.exec(buffer))) { event(buffer.slice(0,match.index)); buffer = buffer.slice(match.index + match[0].length); }
  }
  buffer += decoder.decode(); if (buffer.trim()) event(buffer);
  if (!completed) throw new Error('OpenAI stream ended without response.completed');
  return toAnthropic(completed,body.model);
}

function json(res,status,body) { res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'}); res.end(JSON.stringify(body)); }
const server = http.createServer(async (req,res) => {
  if (req.headers.origin || req.headers['x-api-key'] !== secret && req.headers.authorization !== `Bearer ${secret}`) return json(res,401,{type:'error',error:{type:'authentication_error',message:'Unauthorized'}});
  try {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method !== 'POST' || !['/v1/messages','/v1/messages/count_tokens'].includes(path)) return json(res,404,{type:'error',error:{type:'not_found_error',message:'Not found'}});
    let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 20_000_000) throw Object.assign(new Error('Request too large'),{status:413}); }
    const body = JSON.parse(raw);
    if (path.endsWith('/count_tokens')) return json(res,200,{input_tokens:Math.max(1,Math.ceil(raw.length / 3))});
    const result = await complete(body);
    if (!body.stream) return json(res,200,result);
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache','x-accel-buffering':'no'});
    res.end(anthropicEvents(result));
  } catch (e) { console.error('Gateway error:',e.message); if (!res.headersSent) json(res, Number.isInteger(e.status) && e.status >= 400 && e.status < 600 ? e.status : 400,{type:'error',error:{type:'api_error',message:e.message}}); else res.destroy(); }
});
await new Promise((resolve,reject) => {server.once('error',reject);server.listen(requestedPort,'127.0.0.1',resolve);});
const port = server.address().port;
console.log(`\nClaude Gateway | Using ChatGPT plan | Model: ${model} | 127.0.0.1:${port}`);
console.log('Manage usage: https://chatgpt.com/#settings/Usage');
const sessionEnv = {
  ANTHROPIC_BASE_URL:`http://127.0.0.1:${port}`,
  ANTHROPIC_AUTH_TOKEN:secret,
  ANTHROPIC_MODEL:model,
  ANTHROPIC_DEFAULT_MODEL:model,
  ENABLE_TOOL_SEARCH:'false',
};
const clearEnv = [
  'ANTHROPIC_API_KEY', 'ANTHROPIC_CUSTOM_MODEL_OPTION', 'ANTHROPIC_SMALL_FAST_MODEL',
  'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL',
  'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL',
];
const picker = JSON.stringify(settings);
if (process.argv.includes('--claude')) {
  const env = {...process.env, ...sessionEnv};
  for (const key of clearEnv) delete env[key];
  const child = spawn(process.platform === 'win32' ? 'claude.exe' : 'claude', ['--effort',DEFAULT_EFFORT,'--settings',picker], {stdio:'inherit',env});
  child.on('error',error => {console.error(`Cannot start Claude Code: ${error.message}`); server.close(); process.exitCode = 1;});
  child.on('exit',code => {server.close(); process.exitCode = code ?? 1;});
} else {
  console.log('Open another PowerShell in your project and run:');
  console.log(`Remove-Item ${clearEnv.map(key => 'Env:' + key).join(', ')} -ErrorAction SilentlyContinue`);
  for (const [key, value] of Object.entries(sessionEnv)) console.log(`$env:${key} = '${value}'`);
  // Windows PowerShell 5.1 strips JSON quotes in native command arguments.
  // Escape quotes and non-ASCII characters in model labels for the PowerShell literal.
  const literal = picker.replace(/'|[^\x20-\x7e]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  console.log('$picker = New-TemporaryFile');
  console.log('try {');
  console.log(`  Set-Content -LiteralPath $picker.FullName -Encoding UTF8 -Value '${literal}'`);
  console.log(`  claude --effort ${DEFAULT_EFFORT} --settings $picker.FullName`);
  console.log('} finally { Remove-Item -LiteralPath $picker.FullName }\n');
}
