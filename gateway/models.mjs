function validId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)
    && !/^(?:claude|opus|sonnet|haiku|fable|opusplan|best|inherit|default)(?:-|$)/i.test(id);
}

export async function loadModels(token, preferred, request = fetch) {
  const response = await request('https://api.openai.com/v1/models', {
    headers: {authorization:`Bearer ${token}`},
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`OpenAI model list returned HTTP ${response.status}`);
  const {models} = await response.json();
  if (!Array.isArray(models)) throw new Error('Unexpected ChatGPT model catalog');

  // ChatGPT plan tokens return a different catalog from API keys.
  const visible = new Map();
  for (const entry of models) {
    const id = entry?.slug;
    if (entry?.visibility !== 'list' || !validId(id) || visible.has(id)) continue;
    const name = typeof entry.display_name === 'string' ? entry.display_name.trim() : '';
    visible.set(id, {model:id, label:name || id, description:`${id} · Using ChatGPT plan`});
  }
  if (!visible.size) throw new Error('This ChatGPT account has no visible models. Check plan access.');
  const availableModels = [...visible.keys()];
  if (preferred && !visible.has(preferred)) {
    throw new Error(`GPT_MODEL is unavailable. Unset GPT_MODEL or choose one of: ${availableModels.join(', ')}`);
  }
  return {
    model: preferred || availableModels[0],
    settings: {
      availableModels,
      modelPicker: {replaceBuiltInOptions:true, options:[...visible.values()]},
    },
  };
}
