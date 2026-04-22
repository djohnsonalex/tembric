const runtimeUrl = process.env.TEMBRIC_RUNTIME_URL ?? "http://127.0.0.1:3000";

async function requestJson(pathname, options = {}) {
  const response = await fetch(`${runtimeUrl}${pathname}`, options);
  const rawBody = await response.text();

  let parsedBody;

  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    parsedBody = rawBody;
  }

  if (!response.ok) {
    throw new Error(
      `Request to ${pathname} failed with ${response.status} ${response.statusText}: ${JSON.stringify(parsedBody, null, 2)}`
    );
  }

  return parsedBody;
}

async function main() {
  console.log(`Smoke testing Tembric runtime at ${runtimeUrl}`);

  const health = await requestJson("/health");
  console.log("\nHealth");
  console.log(JSON.stringify(health, null, 2));

  const summarizeFeedback = await requestJson("/v1/prompts/summarize-feedback/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      variables: {
        feedback_text: "Users are confused by onboarding and are dropping before activation."
      }
    })
  });
  console.log("\nText Prompt");
  console.log(JSON.stringify(summarizeFeedback, null, 2));

  const classifyTicket = await requestJson("/v1/prompts/classify-ticket/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      variables: {
        ticket_text: "Customer says they were billed twice and needs a refund."
      }
    })
  });
  console.log("\nStructured Prompt");
  console.log(JSON.stringify(classifyTicket, null, 2));

  console.log("\nSmoke test completed successfully.");
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Smoke test failed: ${message}`);
  process.exitCode = 1;
});
