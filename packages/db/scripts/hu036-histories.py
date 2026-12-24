# TEMPORAL (HU-036 C3, borrar antes del PR): historias al azar con el lector real y el doble de prisma, contra la tabla
# de la SDD, y comparación de los avisos con el lector anterior (b06e030). Nunca escribe en el repo. Desde la raíz:
#   w=$(mktemp -d /tmp/hu036.XXXXXX); cp -Rc node_modules packages package.json tsconfig.base.json vitest.config.ts "$w/"
#   git show b06e030:packages/db/domain/subscriptions.ts > "$w/packages/db/domain/subscriptions-base.ts"
#   python3 packages/db/scripts/hu036-histories.py "$w"
#   (cd "$w" && HISTORIES=500 SEED=5 node_modules/.bin/vitest run packages/db/domain/subscriptions.test.ts -t HISTORIAS)
# Esperado: "NO PROBLEMS", y en NOTICES ningún "UNEXPLAINED". Después, borrar esa carpeta.
import sys
w=sys.argv[1]
core=open(w+'/packages/core/src/tenant-license.test.ts',encoding='utf8').read()
table=core[core.index('  /** The table of the SDD, row by row'):core.index('  it("agrees on the access, until when it lasts')]
p=w+'/packages/db/domain/subscriptions.test.ts'
s=open(p,encoding='utf8').read()
a='import { addBillingPeriod, formatPrice, resolveTenantLicense, tenantSuspendedAt } from "@nutri-bot/core";'
assert s.count(a)==1
s=s.replace(a,'import { addBillingPeriod, formatPrice, resolveTenantLicense, tenantSuspendedAt, tenantAccessEndsAt, resolveNumaTrialStage, pickTenantLicenseNotices, type OwnAccessFacts, type TenantLicenseFacts } from "@nutri-bot/core";\nimport { readTenantLicenseFacts as baseFacts } from "./subscriptions-base";')
anchor='    describe("lecturas", () => {'
assert s.count(anchor)==1
s=s.replace(anchor, table+'''
    it("HISTORIAS", async () => {
      const N = Number(process.env.HISTORIES);
      let seed = Number(process.env.SEED ?? 5);
      const pick = <V>(...o: V[]): V => { seed = (seed * 48_271) % 2_147_483_647; return o[Math.floor((seed / 2_147_483_647) * o.length)]!; };
      const problems: Record<string, [number, string]> = {}, seen: Record<string, number> = {}, notices: Record<string, [number, string]> = {};
      let looks = 0, suspended = 0;
      for (let i = 0; i < N; i++) {
        db.charges = []; db.subs = []; db.events = []; db.offers = []; db.seq = 1; mp = fakeMercadoPago();
        clock = new Date("2027-04-01T12:00:00Z"); db.clockMs = +clock; start = now(); since = null; suspensions = []; lastInvoice = 1000;
        const kind = pick("trial", "trial", "trial", "used", "exempt", "none");
        const T = kind === "used" ? 0 : pick(0, 24, 100);
        db.tenants["tenant-a"] = kind === "exempt" ? EXEMPT : kind === "none" ? NONE : kind === "used" ? { trial: { startedAt: at(0), endsAt: at(0) } } : trialEndsAt(T);
        db.switches = pick<Row[]>([{ mode: "SANDBOX", enabledAt: new Date(0) }], [{ mode: "SANDBOX", enabledAt: new Date(0) }], [{ mode: "SANDBOX", enabledAt: at(-24) }], []);
        db.plans = [pick(monthly(), monthly({ trialLength: null, trialUnit: null }))];
        const refunds = pick(true, false); // con devoluciones no se suscribe con días pagos (lo cierra C8)
        const log = [`${kind} T=${T} E=${db.switches[0] ? hourOf(db.switches[0].enabledAt) : "off"} trialPlan=${db.plans[0]!.trialLength} refunds=${refunds}`];
        const bad = (what: string, extra = "") => { problems[what] ??= [0, `${log.join(" ")} @${hourOf(clock)} ${extra}`]; problems[what]![0]++; };
        const paidEnd = () => Math.max(-Infinity, ...db.charges.filter((c) => c.status === "APPROVED").map((c) => +c.periodEnd));
        const look = async (what = "time") => {
          looks++;
          const { subscription, own } = await readTenantLicenseFacts("tenant-a");
          const licensed = resolveTenantLicense(subscription, clock, own), readOnly = licensed.mode === "read_only";
          seen[licensed.reason] = (seen[licensed.reason] ?? 0) + 1;
          if (readOnly) suspended++;
          if (readOnly && !since) since = now();
          if (!readOnly) since = null;
          const date = tenantSuspendedAt(subscription, clock, own);
          if ((date?.getTime() ?? null) !== (since?.getTime() ?? null)) bad(`date moved after ${what}`, `real ${since && hourOf(since)} says ${date && hourOf(date)}`);
          const [mode, reason, end] = table(subscription, own, +clock);
          if ([licensed.mode, licensed.reason, "endsAt" in licensed ? +licensed.endsAt : undefined].join() !== [mode, reason, end].join()) bad("oracle disagrees", `${JSON.stringify(licensed)} ${mode} ${reason}`);
          if (resolveTenantLicense(subscription, clock, { ...own, billingEnabledAt: null }).mode !== "full") bad("read-only with billing off");
          const trialEnds = Math.max(-Infinity, +(db.tenants["tenant-a"]!.trial?.endsAt ?? -Infinity), ...db.subs.filter((s) => s.authorizedAt).map((s) => +(s.trialEndsAt ?? -Infinity)));
          if (readOnly && +clock < Math.max(paidEnd(), trialEnds)) bad("up to date but read-only");
          const paidOnce = db.charges.some((c) => c.approvedAt), covered = paidOnce || db.subs.some((s) => s.trialEndsAt);
          if (paidOnce && licensed.reason === "trial_ended") bad("trial_ended after paying");
          if (covered && licensed.reason === "exempt") bad("exempt again");
          if (kind === "exempt" && !covered && readOnly) bad("exempt was cut");
          const openRow = subsOf("tenant-a").find((s) => s.status !== "CANCELED" && s.authorizedAt);
          const kindOf = resolveNumaTrialStage(subscription, own, clock).kind;
          if (openRow && (licensed.reason === "trial_ended" || kindOf === "ended")) bad("trial_ended with an open subscription");
          if (["running", "card_ready", "charge_rejected", "deadline"].includes(kindOf) && readOnly) bad("stage says it operates");
          if (own.firstChargePendingSince && own.firstChargeRejectedAt) bad("pending and rejected at once");
          const base = await baseFacts("tenant-a");
          const [was, is] = [base, subscription].map((f) => JSON.stringify(f ? pickTenantLicenseNotices(f, clock) : []));
          if (was !== is) {
            const usedRefund = db.charges.some((c) => c.refundedAt && c.refundedAt >= c.periodEnd);
            const cameBackUncovered = !covered && subsOf("tenant-a").filter((s) => s.authorizedAt).length > 1;
            const why = usedRefund ? "a month refunded once it was over (N14)" : cameBackUncovered ? "authorized again without ever being covered" : "UNEXPLAINED";
            const k = `${why}: ${JSON.parse(was!).map((n: Row) => n.kind)} -> ${JSON.parse(is!).map((n: Row) => n.kind)}`;
            notices[k] ??= [0, `${log.join(" ")} @${hourOf(clock)} was ${was} is ${is}`]; notices[k]![0]++;
          }
          return licensed;
        };
        await look();
        for (let k = 0; k < 16; k++) {
          const end = paidEnd();
          if (end > +clock + 60 * HOUR && pick(true, true, false)) { advance(end - +clock - pick(1, 2, 30) * HOUR); await look("jump"); }
          for (let h = pick(1, 2, 9, 24, 30, 50, 75); h > 0; h--) { advance(HOUR); await look(); }
          const row = subsOf("tenant-a").find((s) => s.status !== "CANCELED");
          const wasReadOnly = since !== null;
          const due = row?.authorizedAt && (row.status === "PENDING" || +clock >= Math.max(+(row.trialEndsAt ?? 0), +(row.paidUntil ?? 0)));
          const options: string[] = ["nothing", "billing"];
          if (row) options.push("cancel", "cancel"); else if (!(refunds && end > +clock)) options.push("authorize", "authorize", "authorize");
          if (due) options.push("approve", "decline", "decline");
          if (row?.status === "PAST_DUE") options.push("retry");
          if (refunds && db.charges.some((c) => c.status === "APPROVED")) options.push("refund", "chargeback");
          const event = pick(...options);
          if (event === "nothing") continue;
          log.push(`${hourOf(clock)}:${event}`);
          const covEnd = Math.max(...db.subs.map((s) => Math.max(+(s.trialEndsAt ?? -Infinity), ...db.charges.filter((c) => c.subscriptionId === s.id && c.periodEnd && (!c.refundedAt || c.refundedAt >= c.periodEnd)).map((c) => +c.periodEnd))), -Infinity);
          if (event === "billing") {
            if (pick(true, false, false)) await syncSubscriptionBillingSwitch({ env: db.switches[0]?.enabledAt ? {} : ENV, now });
          } else await EVENTS[event as keyof typeof EVENTS]();
          const after = await look(event);
          const freeDays = event === "authorize" && after.reason === "trial"; // los 7 días del plan: se van en C4 (N7)
          if (wasReadOnly && after.mode === "full" && ["cancel", "authorize", "refund", "chargeback", "retry"].includes(event) && !freeDays) bad(`gained access by ${event}`, after.reason);
          if (wasReadOnly && after.mode === "full" && event === "decline" && !(+row!.authorizedAt <= covEnd)) bad("gained access by a declined card", after.reason);
        }
      }
      console.log(`HISTORIES ${N}, looks ${looks}, read-only ${suspended}, reasons ${JSON.stringify(seen)}`);
      for (const [what, [count, example]] of Object.entries(problems)) console.log(`PROBLEM ${count} x ${what}\\n    ${example}`);
      if (!Object.keys(problems).length) console.log("NO PROBLEMS");
      for (const [what, [count, example]] of Object.entries(notices)) console.log(`NOTICES ${count} x ${what}\\n    ${example.slice(0, 420)}`);
    }, 1_200_000);

'''+anchor)
open(p,'w',encoding='utf8').write(s)
