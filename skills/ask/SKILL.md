---
name: ask
description: Ask the locally installed OpenAI Codex CLI for a GPT second opinion using its existing login.
argument-hint: "<question or coding task>"
disable-model-invocation: true
---

# Consult GPT using Codex

The user's request is: $ARGUMENTS

If the request is empty, ask the user what they want to ask GPT and stop.

Use the Bash tool to run `codex exec --sandbox read-only --skip-git-repo-check -` in the current project directory. Supply a prompt on stdin containing the user's request and any relevant context from this conversation that the user has asked to share. Use a quoted heredoc with a delimiter that does not occur in the prompt; never interpolate the user's text into shell syntax. Tell Codex to answer the request, inspect project files if useful, and not modify files. Do not pass API keys or login tokens, and do not change Codex authentication or model configuration. If the user names a model, pass it with `-m` only if it is a safe literal model identifier.

Wait for the command to finish. Relay the result to the user, clearly identifying it as GPT's response. If it fails, report the error instead of inventing a response. For a missing CLI or unauthenticated session, refer the user to the plugin README. Do not silently retry with another account, provider, or API key.

GPT is a consulted assistant, not the model powering Claude Code. If the user requests changes, use GPT's advice and make changes yourself under the user's existing permissions; do not claim that the read-only Codex session wrote files.
