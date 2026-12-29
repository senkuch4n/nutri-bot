import { afterEach, describe, expect, it, vi } from "vitest";
import { createLicenseNoticeMailer } from "./license-notice-mailer";

const env = {
  ARZIUM_RESEND_API_KEY: "test-key",
  ARZIUM_LICENSE_NOTICE_FROM: "notices@example.test",
};
const notice = {
  to: "owner@example.test",
  subject: "License notice",
  text: "Your license expires soon.",
  idempotencyKey: "notice-123",
};

afterEach(() => vi.restoreAllMocks());

describe("createLicenseNoticeMailer", () => {
  it.each([
    {},
    { ARZIUM_RESEND_API_KEY: env.ARZIUM_RESEND_API_KEY },
    { ARZIUM_LICENSE_NOTICE_FROM: env.ARZIUM_LICENSE_NOTICE_FROM },
    { ...env, ARZIUM_RESEND_API_KEY: "" },
    { ...env, ARZIUM_LICENSE_NOTICE_FROM: "  " },
  ])("disables sending when config is incomplete (%j)", (config) => {
    const request = vi.fn<typeof fetch>();
    expect(createLicenseNoticeMailer(config, request)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("posts the same idempotency key on repeated calls without following redirects", async () => {
    const request = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 202 }));
    const send = createLicenseNoticeMailer(env, request)!;
    expect(await send(notice)).toEqual({ status: "accepted" });
    expect(await send(notice)).toEqual({ status: "accepted" });
    expect(request).toHaveBeenCalledTimes(2);
    for (const call of request.mock.calls) {
      expect(call).toEqual(["https://api.resend.com/emails", {
        method: "POST",
        redirect: "manual",
        signal: expect.any(AbortSignal),
        headers: {
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
          "Idempotency-Key": notice.idempotencyKey,
        },
        body: JSON.stringify({ from: env.ARZIUM_LICENSE_NOTICE_FROM, to: [notice.to], subject: notice.subject, text: notice.text }),
      }]);
    }
  });

  it.each([
    [429, "private response", "retryable"],
    [500, "private response", "retryable"],
    [599, "private response", "retryable"],
    [302, "private response", "permanently_rejected"],
    [400, "private response", "permanently_rejected"],
    [401, "private response", "misconfigured"],
    [403, "private response", "misconfigured"],
    [409, '{"name":"concurrent_idempotent_requests"}', "retryable"],
    [409, '{"name":"invalid_idempotent_request"}', "permanently_rejected"],
    [409, "malformed response", "permanently_rejected"],
  ] as const)("classifies HTTP %i (%s) without retrying or returning response details", async (status, body, expected) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status }));
    expect(await createLicenseNoticeMailer(env, request)!(notice)).toEqual({ status: expected });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("classifies a network rejection without exposing the error or retrying", async () => {
    const request = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("private error"));
    expect(await createLicenseNoticeMailer(env, request)!(notice)).toEqual({ status: "retryable" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("supplies a bounded timeout signal and classifies its abort without retrying", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const request = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }));
    const sent = createLicenseNoticeMailer(env, request)!(notice);
    expect(timeout.mock.calls).toEqual([[10_000]]);
    controller.abort(new DOMException("Timed out", "TimeoutError"));
    expect(await sent).toEqual({ status: "retryable" });
    expect(request).toHaveBeenCalledTimes(1);
  });
});
