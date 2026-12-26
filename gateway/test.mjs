import { test } from 'node:test';
import assert from 'node:assert/strict';
import {toResponses,toAnthropic,anthropicEvents} from './convert.mjs';
import {loadModels} from './models.mjs';

const catalog = models => async () => Response.json({models});

test('lists visible ChatGPT models in account order using their original IDs', async () => {
  const {model, settings} = await loadModels('test-token', undefined, async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/models');
    assert.equal(init.headers.authorization, 'Bearer test-token');
    assert.equal(init.redirect, 'error');
    return Response.json({models:[
      {slug:'gpt-hidden', visibility:'hide'},
      {slug:'gpt-unlisted'},
      {slug:'gpt-z', display_name:'GPT Z', visibility:'list'},
      {slug:'gpt-a', visibility:'list'},
      {slug:'gpt-z', display_name:'Duplicate', visibility:'list'},
      {slug:'claude-fable-5', visibility:'list'},
      {slug:'invalid id', visibility:'list'},
      null,
    ]});
  });
  assert.equal(model, 'gpt-z');
  assert.deepEqual(settings.availableModels, ['gpt-z', 'gpt-a']);
  assert.equal(settings.modelPicker.replaceBuiltInOptions, true);
  assert.deepEqual(settings.modelPicker.options.map(row => [row.model, row.label]),
    [['gpt-z','GPT Z'], ['gpt-a','gpt-a']]);
  assert.ok(!JSON.stringify(settings).includes('test-token'));
});

test('the first visible ID follows changes to the OpenAI list on every launch', async () => {
  const a = {slug:'gpt-a', visibility:'list'};
  const b = {slug:'gpt-b', visibility:'list'};
  assert.equal((await loadModels('test', undefined, catalog([a,b]))).model, a.slug);
  assert.equal((await loadModels('test', undefined, catalog([b,a]))).model, b.slug);
  const pinned = await loadModels('test', a.slug, catalog([b,a]));
  assert.equal(pinned.model, a.slug);
  assert.deepEqual(pinned.settings.availableModels, [b.slug,a.slug]);
  await assert.rejects(loadModels('test', 'gpt-missing', catalog([a,b])), /GPT_MODEL is unavailable/);
});

test('catalog failures and empty lists never select a hardcoded model', async () => {
  await assert.rejects(loadModels('test', undefined, catalog([])), /no visible models/);
  await assert.rejects(loadModels('test', undefined, catalog([{slug:'gpt-x', visibility:'hide'}])), /no visible models/);
  await assert.rejects(loadModels('test', undefined, catalog(null)), /Unexpected/);
  await assert.rejects(loadModels('test', undefined, async () => new Response('private error', {status:403})), /HTTP 403/);
});

test('preserves tool call and result ordering and declares functions',()=>{
  const request = toResponses({system:[{type:'text',text:'Follow instructions'}],messages:[{role:'user',content:'read file'}, {role:'assistant',content:[{type:'tool_use',id:'call_1',name:'Read',input:{path:'a.txt'}}]}, {role:'user',content:[{type:'tool_result',tool_use_id:'call_1',content:'hello'}]}],tools:[{name:'Read',input_schema:{type:'object'}}]},'gpt-test');
  assert.equal(request.instructions,'Follow instructions');
  assert.equal(request.input[1].call_id,'call_1');
  assert.equal(request.input[2].output,'hello');
  assert.equal(request.tools[0].tools[0].name,'Read');
  assert.equal(request.store,false);
  assert.equal(request.reasoning.effort,'max');
});
test('passes explicit effort to Responses API',()=>{
  const request = toResponses({messages:[{role:'user',content:'hello'}],output_config:{effort:'high'}},'gpt-6.1-sol');
  assert.equal(request.reasoning.effort,'high');
});
test('converts assistant response and emits complete Anthropic SSE',()=>{
  const result = toAnthropic({output:[{type:'message',content:[{type:'output_text',text:'Reading'}]},{type:'function_call',call_id:'call_1',name:'Read',arguments:'{"path":"a"}'}],usage:{input_tokens:12,output_tokens:3}},'gpt-test');
  assert.equal(result.stop_reason,'tool_use'); assert.deepEqual(result.content[1].input,{path:'a'});
  const events = anthropicEvents(result); assert.match(events,/event: message_start/); assert.match(events,/input_json_delta/); assert.match(events,/event: message_stop/);
});
test('rejects untranslatable input instead of dropping it',()=>{
  assert.throws(()=>toResponses({messages:[{role:'user',content:[{type:'document'}]}]},'gpt-test'),/Unsupported content/);
  assert.throws(()=>toAnthropic({output:[{type:'function_call',arguments:'{',name:'Read'}]},'x'),/invalid tool arguments/);
});
test('maps system message roles to developer messages for ChatGPT plan',()=>{
  const result = toResponses({messages:[{role:'user',content:'hello'},{role:'system',content:[{type:'text',text:'system text'}]}]},'gpt-6.2-sol');
  assert.equal(result.input[1].role,'developer');
});
