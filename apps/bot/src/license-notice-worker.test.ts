import { afterEach, describe, expect, it, vi } from "vitest";
import type { runTenantLicenseNoticeEmails } from "@nutri-bot/db/domain";
import { createLicenseNoticeWorker } from "./license-notice-worker";

const env = {
  AUTH_URL: "https://panel.example.test/api/auth",
  ARZIUM_RESEND_API_KEY: "test-key",
  ARZIUM_LICENSE_NOTICE_FROM: "app@example.test",
};
const counts = { scanned: 0, accepted: 0, retryable: 0, stopped: 0, nextCursor: null };
const cursor = { tenantId: "tenant-a", userId: "owner-a" };
const link = "https://panel.example.test/ajustes/suscripcion";

function setup(config: NodeJS.ProcessEnv = env) {
  const sweep = vi.fn<typeof runTenantLicenseNoticeEmails>().mockResolvedValue(counts);
  const logError = vi.fn();
  const request = vi.fn<typeof fetch>();
  return { sweep, logError, request, tick: createLicenseNoticeWorker(sweep, logError, config, request) };
}

afterEach(() => vi.useRealTimers());

describe("license notice worker", () => {
  it.each([
    { ...env, ARZIUM_RESEND_API_KEY: " " },
    { ...env, ARZIUM_LICENSE_NOTICE_FROM: undefined },
    { ...env, AUTH_URL: undefined },
    { ...env, AUTH_URL: "//panel.example.test" },
    { ...env, AUTH_URL: "http://panel.example.test" },
    { ...env, AUTH_URL: "https://panel.example.test@other.example.test" },
    { ...env, AUTH_URL: "https:///other.example.test" },
  ])("skips DB and provider with incomplete or unsafe config %#", async (config) => {
    const { tick, sweep, request, logError } = setup(config);
    await tick();
    expect(sweep).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  it("uses the current time and advances one page per tick, restarting at the end", async () => {
    vi.useFakeTimers();
    const { tick, sweep } = setup();
    sweep.mockResolvedValueOnce({ ...counts, nextCursor: cursor });
    const start = Date.parse("2026-12-06T03:00:00-03:00");
    for (let i = 0; i < 3; i++) {
      vi.setSystemTime(start + i * 120_000);
      await tick();
      expect(sweep).toHaveBeenCalledTimes(i + 1);
      expect(sweep).toHaveBeenLastCalledWith(new Date(start + i * 120_000), expect.any(Function), {
        regularizationLink: link, ...(i === 1 ? { after: cursor } : {}),
      });
    }
  });

  it("drops overlapping ticks, keeps the cursor on DB error, and logs no raw data", async () => {
    const { tick, sweep, logError } = setup();
    let fail!: (error: Error) => void;
    sweep.mockResolvedValueOnce({ ...counts, nextCursor: cursor });
    sweep.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    await tick();
    const inFlight = tick();
    await tick();
    expect(sweep).toHaveBeenCalledTimes(2);
    fail(new Error("owner@example.test secret"));
    await expect(inFlight).resolves.toBeUndefined();
    expect(logError.mock.calls).toEqual([["Error enviando avisos de licencia"]]);
    await tick();
    expect(sweep).toHaveBeenCalledTimes(3);
    expect(sweep.mock.calls[2]?.[2]?.after).toEqual(cursor);
  });

  it("logs a refused provider configuration without private data and keeps the cursor", async () => {
    const { tick, sweep, logError } = setup();
    sweep.mockResolvedValueOnce({ ...counts, nextCursor: cursor, misconfigured: true });
    await tick();
    expect(logError.mock.calls).toEqual([["Resend rechazó la clave o el remitente de los avisos de licencia"]]);
    await tick();
    expect(sweep.mock.calls[1]?.[2]?.after).toEqual(cursor);
  });

  it.each([[202, "accepted"], [429, "retryable"], [422, "permanently_rejected"]])(
    "passes the Resend outcome through to DB (%i → %s)", async (status, result) => {
      const { tick, sweep, request, logError } = setup();
      const notice = { to: "owner@example.test", subject: "Aviso", text: link, idempotencyKey: "db-key" };
      request.mockResolvedValue(new Response(null, { status }));
      const outcome = vi.fn();
      sweep.mockImplementationOnce(async (_at, send) => {
        outcome(await send(notice));
        return counts;
      });
      await tick();
      expect(outcome.mock.calls).toEqual([[{ status: result }]]);
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith("https://api.resend.com/emails", expect.objectContaining({
        headers: { Authorization: "Bearer test-key", "Content-Type": "application/json", "Idempotency-Key": "db-key" },
        body: JSON.stringify({ from: "app@example.test", to: [notice.to], subject: notice.subject, text: notice.text }),
      }));
      expect(logError).not.toHaveBeenCalled();
    },
  );
});
