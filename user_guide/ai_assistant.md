# AI assistant

Use **Ask AI Assistant** from the sparkle button in an editable page toolbar, or press `⌘K` (`Ctrl+K` on Windows and Linux). Ask it to draft, rewrite, summarize, or expand content. The assistant receives the current page and any selected passage. Include up to three public links in the prompt to use them as references.

Review the suggestion alongside **Original passage**. Choose **Replace** to rewrite your selection or **Insert** to add text at the cursor. **Regen** requests a new suggestion. **Discard** and **Cancel** leave the page unchanged. If somebody edited the page while you waited, copy the suggestion or select the passage again.

## AI Capabilities for administrators

1. Open **Server Settings → AI Capabilities**. Under **OpenAI connection**, enter your API key and a Chat Completions model available to your account. The default is `gpt-5.6-sol`. Leave the optional endpoint blank for OpenAI. Changing a gateway requires a new key and an HTTPS address.
2. Choose **Configured providers**, **Local Ollama only** or **Disabled** under **AI processing**. The local option requires an Ollama endpoint on the API server's loopback interface. It blocks external reference fetching and any nonlocal background provider.
3. Under **Feature access**, select **Server defaults**. Writing, public URL references, checkpoint summaries and indexing start on. Reviews, cited answers, structured authoring and discussion tools start off. Each dropdown has three choices. **On** enables the feature. **Off** disables it but allows a space to opt in. **Blocked** prevents exceptions.
4. Choose a team, personal space or project under **Settings scope**. Select **Include spaces I haven’t joined** to see the full directory. Spaces have a fourth choice, **Inherit**, which follows the parent. A locked dropdown shows **Blocked** and indicates which policy prevents changes. If the block is lifted, the previous choice applies again. A project inherits its team's choice before applying its own. Use **Reset space to inherited** to remove all exceptions for that space.
5. Choose **Save Changes** to save all scopes together. **Show routing and usage** shows the saved destinations and request counts since the current API replica started. **Test saved connection** sends a short synthetic prompt and may incur a charge.

For a limited pilot, leave page reviews off at the server and enable them in just one project. See [AI reviews and multi-page maintenance](ai_maintenance.md) for the workflow.

Keys are shared across the installation. Only server administrators can manage them and the space overrides. Blank key input keeps the saved key. Removing it resets its endpoint. An environment key may still be active. Saving a key for the assistant does not switch the background provider used for checkpoint summaries and indexing. Disabling indexing stops new embedding requests for the space and retains old vectors.

## OpenAI environment settings

| Setting | When to use it |
| --- | --- |
| `OPENAI_API_KEY` | Required OpenAI API key. `OPENAI_KEY` is also accepted for existing installations. |
| `OPENAI_MODEL` | Optional override for the chat model. |
| `OPENAI_BASE_URL` | Optional API-compatible base URL, including its `/v1` path when your gateway uses one. |
| `OPENAI_EMBED_MODEL` | Optional embedding model override. |

The Admin UI encrypts the saved key with the server's settings-encryption key. For multi-replica deployments, set the same `KOLLAB_SETTINGS_ENCRYPTION_KEY` on every API replica. If it is omitted, Kollab uses the server's shared `JWT_SECRET` as the encryption key.

Restart the API service after changing server environment variables. If OpenAI is not configured, Kollab can still use a configured Gemini key or local Ollama service.
