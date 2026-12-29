type LicenseNotice = { to: string; subject: string; text: string; idempotencyKey: string };
type LicenseNoticeResult = { status: "accepted" | "retryable" | "permanently_rejected" | "misconfigured" };

const REQUEST_TIMEOUT_MS = 10_000;

// Resend retains idempotency keys for 24 hours. The caller owns retries and key reuse.
export function createLicenseNoticeMailer(
  env: NodeJS.ProcessEnv = process.env,
  request: typeof fetch = fetch,
): ((notice: LicenseNotice) => Promise<LicenseNoticeResult>) | null {
  const key = env.ARZIUM_RESEND_API_KEY?.trim();
  const from = env.ARZIUM_LICENSE_NOTICE_FROM?.trim();
  if (!key || !from) return null;

  return async ({ to, subject, text, idempotencyKey }) => {
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await request("https://api.resend.com/emails", {
        method: "POST",
        redirect: "manual",
        signal,
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
    } catch {
      return { status: "retryable" };
    }

    if (response.status === 409) {
      try {
        const body: unknown = await response.json();
        if (typeof body === "object" && body !== null && "name" in body &&
            body.name === "concurrent_idempotent_requests") {
          return { status: "retryable" };
        }
      } catch (error) {
        // A malformed conflict is not evidence of a concurrent request.
        if (signal.aborted || error instanceof TypeError) return { status: "retryable" };
      }
      return { status: "permanently_rejected" };
    }

    // No response content is needed for any other status.
    void response.body?.cancel().catch(() => {});
    if (response.ok) return { status: "accepted" };
    // Bad key or unverified domain: it affects every notice and none was processed.
    if (response.status === 401 || response.status === 403) return { status: "misconfigured" };
    if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
      return { status: "retryable" };
    }
    return { status: "permanently_rejected" };
  };
}
