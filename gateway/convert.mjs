import { randomUUID } from 'node:crypto';

export const DEFAULT_EFFORT = 'max';

export function toResponses(body, model) {
  if (!Array.isArray(body.messages)) throw new Error('messages must be an array');
  const input = [];
  for (const msg of body.messages) {
    if (!['user', 'assistant', 'system'].includes(msg.role)) throw new Error('Unsupported message role');
    const blocks = typeof msg.content === 'string' ? [{type:'text', text:msg.content}] : msg.content;
    if (!Array.isArray(blocks)) throw new Error('Invalid message content');
    let pending = [];
    const flush = () => { if (pending.length) { input.push({role:msg.role === 'system' ? 'developer' : msg.role, content:pending}); pending = []; } };
    for (const b of blocks) {
      if (b.type === 'text') pending.push({type:msg.role === 'assistant' ? 'output_text' : 'input_text', text:b.text || ''});
      else if (b.type === 'image' && msg.role === 'user' && b.source?.type === 'base64') pending.push({type:'input_image', image_url:`data:${b.source.media_type};base64,${b.source.data}`});
      else if (b.type === 'tool_use' && msg.role === 'assistant') { flush(); input.push({type:'function_call', namespace:'claude', call_id:b.id, name:b.name, arguments:JSON.stringify(b.input ?? {})}); }
      else if (b.type === 'tool_result' && msg.role === 'user') { flush(); const output = typeof b.content === 'string' ? b.content : JSON.stringify(b.content ?? ''); input.push({type:'function_call_output', call_id:b.tool_use_id, output:b.is_error ? `Tool error: ${output}` : output}); }
      else if (b.type === 'thinking' || b.type === 'redacted_thinking') continue;
      else throw new Error(`Unsupported content block: ${b.type}`);
    }
    flush();
  }
  const system = typeof body.system === 'string' ? body.system : (body.system || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const effort = body.output_config?.effort ?? DEFAULT_EFFORT;
  if (!['low','medium','high','xhigh','max'].includes(effort)) throw new Error(`Unsupported reasoning effort: ${effort}`);
  const result = {model, input, store:false, stream:true, reasoning:{effort}};
  if (system) result.instructions = system;
  if (body.tools?.length) {
    const funcs = body.tools.map(t => {
      if (!t.name || !t.input_schema || t.type && t.type !== 'custom') throw new Error(`Unsupported tool: ${t.name || t.type}`);
      return {type:'function', name:t.name, description:t.description || '', parameters:t.input_schema, strict:false};
    });
    result.tools = [{type:'namespace', name:'claude', description:'Tools provided by the local Claude Code harness', tools:funcs}];
    if (body.tool_choice?.type === 'none') result.tool_choice = 'none';
    else if (body.tool_choice?.type === 'any') result.tool_choice = 'required';
    else if (body.tool_choice?.type === 'tool') throw new Error('Forced named tool selection is not supported');
  }
  return result;
}

export function toAnthropic(response, model) {
  const content = [];
  for (const item of response.output || []) {
    if (item.type === 'message') for (const c of item.content || []) {
      if (c.type === 'output_text') content.push({type:'text', text:c.text});
      else if (c.type === 'refusal') content.push({type:'text', text:c.refusal});
      else throw new Error(`Unsupported response content: ${c.type}`);
    }
    else if (item.type === 'function_call') {
      let parsed; try { parsed = JSON.parse(item.arguments || '{}'); } catch { throw new Error('Model returned invalid tool arguments'); }
      content.push({type:'tool_use', id:item.call_id, name:item.name.replace(/^claude\./, ''), input:parsed});
    } else if (item.type !== 'reasoning') throw new Error(`Unsupported output item: ${item.type}`);
  }
  return {id:`msg_${randomUUID().replaceAll('-','')}`, type:'message', role:'assistant', model, content, stop_reason:content.some(x => x.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence:null, usage:{input_tokens:response.usage?.input_tokens || 0, output_tokens:response.usage?.output_tokens || 0}};
}

export function anthropicEvents(message) {
  const events = [];
  const emit = (name, value) => events.push(`event: ${name}\ndata: ${JSON.stringify({type:name,...value})}\n\n`);
  emit('message_start', {message:{...message, content:[], stop_reason:null, usage:{input_tokens:message.usage.input_tokens, output_tokens:0}}});
  message.content.forEach((block,index) => {
    if (block.type === 'text') { emit('content_block_start',{index,content_block:{type:'text',text:''}}); emit('content_block_delta',{index,delta:{type:'text_delta',text:block.text}}); }
    else { emit('content_block_start',{index,content_block:{type:'tool_use',id:block.id,name:block.name,input:{}}}); emit('content_block_delta',{index,delta:{type:'input_json_delta',partial_json:JSON.stringify(block.input)}}); }
    emit('content_block_stop',{index});
  });
  emit('message_delta',{delta:{stop_reason:message.stop_reason,stop_sequence:null},usage:{output_tokens:message.usage.output_tokens}});
  emit('message_stop',{});
  return events.join('');
}
