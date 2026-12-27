# Turning on the AI stuff

It's off unless you do this.

Configure these server-side environment variables. Do not paste a provider key into the browser, commit it, or send it in chat. In development, an ignored `.env` file works; in production use your hosting platform's protected environment settings.

- `OPENAI_API_KEY`: a provider key for a project you control. Use a budget and check its terms and privacy settings.
- `OPENAI_MODEL`: an available OpenAI model ID that supports Chat Completions and `max_completion_tokens`.
- `FLOWER_AI_ACCESS`: a separate strong access code you give only to users allowed to spend against the key. Users enter this code, never the provider key, in **AI setup and privacy** and opt in there. It is held only in the current tab.

AI sends the input text to the provider. Get any needed permission for shared material, and check your tournament's AI rules. Use is limited to eight requests per minute per running function instance. On Cloudflare several instances can run at once, so this is not a real limit or a billing cap. Add provider-level budget controls. The provider integration is wired but not verified with a live key. The app was tested using simulated AI output and with AI disabled.
