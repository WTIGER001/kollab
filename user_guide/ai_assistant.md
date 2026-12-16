# AI assistant

Use **Ask AI Assistant** from the sparkle button in an editable page toolbar, or press `⌘K` (`Ctrl+K` on Windows and Linux). Ask it to draft, rewrite, summarize, or expand content. The assistant receives the current page and any selected passage. Include up to three public links in the prompt to use them as references.

Review the suggestion alongside **Original passage**. Choose **Replace** to rewrite your selection or **Insert** to add text at the cursor. **Regen** requests a new suggestion. **Discard** and **Cancel** leave the page unchanged. If somebody edited the page while you waited, copy the suggestion or select the passage again.

## Configure OpenAI

Administrators can open **Server Settings → General** and use the **OpenAI assistant** section to paste an API key, select a model, and set an optional API-compatible base URL. After you save, the key is not shown again; leave that field empty later to keep the saved key. Kollab uses OpenAI before Gemini when both keys are configured, and defaults to `gpt-5.6-sol`.

| Setting | When to use it |
| --- | --- |
| `OPENAI_API_KEY` | Required OpenAI API key. `OPENAI_KEY` is also accepted for existing installations. |
| `OPENAI_MODEL` | Optional override for the chat model. |
| `OPENAI_BASE_URL` | Optional API-compatible base URL, including its `/v1` path when your gateway uses one. |
| `OPENAI_EMBED_MODEL` | Optional embedding model override. |

The Admin UI encrypts the saved key with the server's settings-encryption key. For multi-replica deployments, set the same `KOLLAB_SETTINGS_ENCRYPTION_KEY` on every API replica. If it is omitted, Kollab uses the server's shared `JWT_SECRET` as the encryption key.

Restart the API service after changing server environment variables. If OpenAI is not configured, Kollab can still use a configured Gemini key or local Ollama service.
