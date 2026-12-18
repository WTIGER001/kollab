# AI assistant

Use **Ask AI Assistant** from the sparkle button in an editable page toolbar, or press `⌘K` (`Ctrl+K` on Windows and Linux). Ask it to draft, rewrite, summarize, or expand content. The assistant receives the current page and any selected passage. Include up to three public links in the prompt to use them as references.

Review the suggestion alongside **Original passage**. Choose **Replace** to rewrite your selection or **Insert** to add text at the cursor. **Regenerate** requests a new suggestion. **Discard** and **Cancel** leave the page unchanged. If somebody edited the page while you waited, copy the suggestion or select the passage again.

## AI Capabilities for administrators

1. Open **Server Settings → AI Capabilities**. Under **OpenAI connection**, enter your API key and a Chat Completions model available to your account. The default is `gpt-5.6-sol`. Leave the optional endpoint blank for OpenAI. Changing a gateway requires a new key and an HTTPS address.
2. Choose **Configured providers**, **Local Ollama only** or **Disabled** under **AI processing**. The local option requires an Ollama endpoint on the API server's loopback interface. It blocks external reference fetching and any nonlocal background provider.
3. Under **Feature access**, select **Server defaults**. Writing, public URL references, checkpoint summaries and indexing start on. Reviews, cited answers, structured authoring and discussion tools start off. Each dropdown has three choices. **On** enables the feature. **Off** disables it but allows a space to opt in. **Blocked** prevents exceptions.
4. Choose a team, personal space or project under **Settings scope**. Select **Include spaces I haven’t joined** to see the full directory. Spaces have a fourth choice, **Inherit**, which follows the parent. A locked dropdown shows **Blocked** and indicates which policy prevents changes. If the block is lifted, the previous choice applies again. A project inherits its team's choice before applying its own. Use **Reset space to inherited** to remove all exceptions for that space.
5. Choose **Save Changes** to save all scopes together. **Show routing and usage** shows the saved destinations and request counts since the current API replica started. **Test OpenAI connection** sends a short sample to OpenAI or your configured gateway and may incur a charge.

### Check whether a key is set

Look beside **OpenAI connection**. The badge reflects the last saved configuration. A checkmark confirms a key is present. Use **Test OpenAI connection** to check that the key and model work together.

- **OpenAI key configured · Saved** means Kollab holds an encrypted key. Leave the password field empty to keep it. A replacement or removal takes effect after **Save Changes**.
- **OpenAI key configured · Environment** means the server supplies the key. A saved key takes precedence. Removing a saved key restores the environment key if one exists.
- **No OpenAI key** means selecting a model alone will not enable OpenAI. Enter a key and save before testing.

If the test is unavailable, check for unsaved changes and make sure **AI processing** allows configured providers. To test a different active provider when OpenAI is unavailable, open **Show routing and usage** and check its name before testing.

For a limited pilot, leave page reviews off at the server and enable them in just one project. See [AI reviews and multi-page maintenance](ai_maintenance.md) for the workflow.

Keys are shared across the installation. Only server administrators can manage them and the space overrides. Blank key input keeps the saved key. Removing it resets its endpoint. An environment key may still be active. Saving a key for the assistant does not switch the background provider used for checkpoint summaries and indexing. Disabling indexing stops new embedding requests for the space and retains old vectors.

## Check usage and set a budget

Open **Server Settings → AI Capabilities → Usage & spending**. Choose a month and **Load month** to refresh. Group requests by **Capability**, **User** or **Space**. You can see input and output tokens, failed requests and in-progress reservations. Background indexing can appear as **Background**. A request covering several spaces counts once under **Multiple spaces**.

Enter the input and output rates in US dollars per million tokens. Use rates appropriate for your installation. Kollab applies one pair of rates to all models, including earlier months. If you use several providers, the result is an approximation. Provider-reported tokens take precedence where available. Other counts are estimates.

Enter a monthly limit in US dollars and choose **Save budget**. This button saves immediately, separately from **Save Changes**. A limit of zero leaves spending unrestricted. Both rates must be positive to enable the limit. The budget covers the whole installation and resets at the start of each UTC month.

Kollab reserves space for the request and its potential reply before sending it. An operation can be blocked while the dashboard still shows money remaining. Failed requests without a token count can keep the full estimate. Use your provider’s billing report to confirm actual charges.

## OpenAI environment settings

| Setting | When to use it |
| --- | --- |
| `OPENAI_API_KEY` | Required OpenAI API key. `OPENAI_KEY` is also accepted for existing installations. |
| `OPENAI_MODEL` | Optional override for the chat model. |
| `OPENAI_BASE_URL` | Optional API-compatible base URL, including its `/v1` path when your gateway uses one. |
| `OPENAI_EMBED_MODEL` | Optional embedding model override. |

The Admin UI encrypts the saved key with the server's settings-encryption key. For multi-replica deployments, set the same `KOLLAB_SETTINGS_ENCRYPTION_KEY` on every API replica. If it is omitted, Kollab uses the server's shared `JWT_SECRET` as the encryption key.

Restart the API service after changing server environment variables. If OpenAI is not configured, Kollab can still use a configured Gemini key or local Ollama service.
