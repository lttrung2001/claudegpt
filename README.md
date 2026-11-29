# Claude Gateway

A local gateway that lets Claude Code use ChatGPT and Codex models through an eligible ChatGPT account. Claude Code manages the session, tools, and permissions; the GPT model handles requests and decides which tools to call.

> **Status:** Experimental. This project is not an official OpenAI or Anthropic product. Protocols and services may change; see [Limitations](#limitations) before use.

## Requirements

- Windows, PowerShell 5.1 or later, and an internet connection. The installer and persistent sign-in have been tested on Windows.
- [Node.js 20 or later](https://nodejs.org/) and the [native Windows installation of Claude Code](https://code.claude.com/docs/en/setup), with `node.exe` and `claude.exe` on your PATH. The launcher currently uses `claude.exe`.
- An eligible ChatGPT account with permission to use its plan in the application. Model availability and usage limits depend on your account and OpenAI. The gateway does not require an API key or Codex CLI.
- Git if you want to clone the repository. You can also download a ZIP archive.

## Installation

1. On GitHub, select **Code → Download ZIP**, extract it to a permanent location, and open PowerShell in the extracted directory. Alternatively, clone the repository:

   ```powershell
   git clone https://github.com/lttrung2001/claudegpt.git
   cd claudegpt
   ```

2. Run the installer once:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
   ```

   The script checks for Node.js and Claude Code, then adds the repository's `gateway` directory to the **current Windows user's PATH**. It does not install npm packages or change global Claude Code settings. Keep the repository in place; if you move it, run the installer again from the new location and remove the old PATH entry if desired.

3. Open a **new terminal** in the project you want to work on and run:

   ```powershell
   claudegpt
   ```

   On first use, open the printed link if your browser does not open automatically, sign in to ChatGPT, and grant permission to use your plan. Claude Code starts in the current directory. On later runs, the gateway uses the saved session while it remains valid.

To launch using the mouse, drag a project folder onto `gateway/claudegpt.cmd`. If you double-click the file without supplying a folder, the working directory depends on how Windows launches it and may not be the project currently open in Explorer.

## Model selection

Enter `/model` in a `claudegpt` session:

| Selection | OpenAI model | Model ID |
| --- | --- | --- |
| Fable or Fable - GPT Astra | GPT-6.2 Astra | `gpt-6.2-astra` |
| Opus | GPT-6.2 Sol | `gpt-6.2-sol` |
| Sonnet | GPT-6.1 Terra | `gpt-6.1-terra` |
| Haiku | GPT-6 Luna | `gpt-6-luna` |

Opus/Sol is the default, with initial effort set to `medium`. The gateway adds **Fable - GPT Astra** as a custom model option and also maps requests with a Fable model ID to Astra. Some Claude Code background requests also use the model assigned to Haiku. These selections use GPT, not the corresponding Claude models. To return to regular Claude, exit the gateway session and run `claude` normally.

### Optional configuration

Set environment variables **before** starting `claudegpt`. A model must be available to your account and eligible for ChatGPT plan usage.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GPT_FABLE_MODEL` | `gpt-6.2-astra` | Fable |
| `GPT_MODEL` | `gpt-6.2-sol` | Opus and the starting model |
| `GPT_SONNET_MODEL` | `gpt-6.1-terra` | Sonnet |
| `GPT_HAIKU_MODEL` | `gpt-6-luna` | Haiku and background tasks |
| `GATEWAY_PORT` | Automatically selected free port | Fixed localhost port, if needed |

For example, in PowerShell:

```powershell
$env:GPT_MODEL = 'gpt-6.1-sol'
claudegpt
```

These variables apply only to the current PowerShell window unless you persist them yourself. The gateway maps `output_config.effort` to `reasoning.effort`; when Claude Code does not send a value, the gateway uses `medium`.

## Sign-in, security, and usage

The gateway uses [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) and asks you to grant plan usage permission. An existing Codex login does not automatically authorize the gateway. On Windows, tokens are encrypted with DPAPI for the current Windows user and saved at `%LOCALAPPDATA%\ClaudeGptGateway\session.dpapi`. The gateway refreshes tokens automatically and allows one process to use the saved session at a time.

To remove the locally saved session, exit the gateway and run:

```powershell
claudegpt --logout
```

This command removes only the local session. To revoke access with OpenAI, go to ChatGPT **Settings → Security and login → Sign in with ChatGPT**. If the session expires, is revoked, or cannot be decrypted, you may need to remove it and sign in again.

The gateway listens on `127.0.0.1`, uses a locally generated authentication token for each session, and rejects requests with an `Origin` header. Prompts, file contents, and tool results sent by Claude Code to the gateway are sent to OpenAI. Monitor usage in [ChatGPT Settings → Usage](https://chatgpt.com/#settings/Usage). If you allow credits after reaching your included limits, charges depend on your account settings; OpenAI API and ChatGPT billing are separate. Costs displayed by Claude Code for custom models are estimates, not your ChatGPT bill.

## Limitations

- The gateway converts Claude Messages to OpenAI Responses; it does not support the full protocol or every Claude Code feature. Text, user-provided base64 images, and ordinary function tools are handled; unsupported content or tools may produce an error. MCP, subagents, and images have not been comprehensively tested.
- Responses are buffered until OpenAI completes them before being sent to Claude Code, so tokens are not displayed in real time. The gateway's input token count is an estimate; hidden reasoning is not preserved across turns.
- Only one gateway can use the saved session at a time. Model access and ChatGPT plan capabilities can change by account and are subject to [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).
- The repository includes an older `/gpt-assistant:ask` plugin in `.claude-plugin/` and `skills/`; it is a separate Codex integration and is not required to run the gateway.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `claudegpt` is not recognized | Open a new terminal after installation. Run `install.ps1` again from the repository and check that `gateway/claudegpt.cmd` exists. |
| `node` or `claude` is not found | Install the tools listed in Requirements and open a new terminal before running the installer again. |
| Another gateway is using the session | Exit the open `claudegpt` session and try again. |
| Sign-in fails or the token expires | Close the gateway, run `claudegpt --logout`, then run `claudegpt` and grant permission again. |
| A model is unavailable or a usage limit is reached | Check model access and usage in ChatGPT. Choose another model available to your account with the relevant environment variable. |
| `unrecognized_model` appears or displayed costs look wrong | Claude Code may not recognize GPT model names. If the request completes, check the actual model and usage in ChatGPT. |

## Development and testing

No npm dependencies are required to run the conversion tests:

```powershell
node gateway/test.mjs
```

Gateway code is in `gateway/`; `install.ps1` only configures PATH. Do not commit credentials, tokens, or logs containing sensitive data.

## License

Released under the [MIT License](LICENSE).
