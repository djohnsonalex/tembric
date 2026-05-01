# Tembric Demo

This demo project gives you one runnable prompt for trying the local studio.

The prompt lives at `prompts/tag-feedback/`. It takes feedback text and returns structured JSON with a category and sentiment. Edit it in the studio, run it in the playground, then save and publish a new version when you want the local runtime endpoint to serve it.

After the prompt is published locally, your app can call:

```sh
curl http://127.0.0.1:3000/v1/prompts/tag-feedback/run \
  -H "Content-Type: application/json" \
  -d "{\"variables\":{\"feedback_text\":\"The onboarding is clear, but pricing is hard to find.\"}}"
```
