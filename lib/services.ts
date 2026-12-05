import { cache } from "@/core/utils/cache.ts";
import { Env } from "@/core/utils/env.ts";
import { importMasterKey, Keyring } from "@/lib/core/keyring.ts";
import { QuotaGuard } from "@/lib/core/quotaGuard.ts";
import { RateLimiter } from "@/lib/core/rateLimiter.ts";
import { Entitlements } from "@/lib/billing/entitlements.ts";
import { BillingService } from "@/lib/billing/billing.ts";
import { GitHubApi } from "@/lib/github/githubApi.ts";
import { PaymentService } from "@/lib/payments/payments.ts";
import { RentalService } from "@/lib/rentals/rentals.ts";
import { EarningsService } from "@/lib/market/earnings.ts";
import { DisputeService } from "@/lib/market/market.ts";
import { StripeGateway } from "@/lib/payments/stripe.ts";
import { Wallet } from "@/plugins/Huruf-Tech/thunder-core/lib/wallet.ts";
import { keyringModel } from "@/schemas/crypto/keyring.ts";
import {
  $planFeatures,
  $planLimits,
  planModel,
} from "@/schemas/billing/plan.ts";
import { rateCounterModel } from "@/schemas/limits/rateCounter.ts";
import { tenantUsageModel } from "@/schemas/limits/tenantUsage.ts";

/** Composition root (PLAN §23.1): every service is built once, here, at module load. */

// getSync on purpose: the master key must come from the process env, never
// from the DB-backed `envs` fallback that `Env.get` would consult.
export const keyring = new Keyring(
  keyringModel,
  () => importMasterKey(Env.getSync("DEPLOY_MASTER_KEY")),
);

export const quotaGuard = new QuotaGuard(tenantUsageModel);

export const rateLimiter = new RateLimiter(rateCounterModel);

export const githubApi = new GitHubApi();

const freePlan = cache(async () => {
  const plan = await planModel.findOne(
    { isFree: true },
    { projection: { limits: 1, features: 1 } },
  );

  // An unseeded database still gets the Free defaults from the schema.
  return {
    plan: plan?._id,
    limits: $planLimits.parse(plan?.limits ?? {}),
    features: $planFeatures.parse(plan?.features ?? {}),
  };
}, 60_000);

export const entitlements: Entitlements = new Entitlements({
  currentPeriod: (tenant, now) => billing.currentPeriod(tenant, now),
  freePlan,
  planNow: async (plan) => {
    const doc = await planModel.findOne({ _id: plan }, {
      projection: { limits: 1, features: 1 },
    });
    return {
      limits: $planLimits.parse(doc?.limits ?? {}),
      features: $planFeatures.parse(doc?.features ?? {}),
    };
  },
  renew: (tenant): Promise<void> => billing.renewIfDue(tenant),
  enforce: (tenant, resolved): Promise<void> =>
    billing.enforceLimits(tenant, resolved),
});

export const billing: BillingService = new BillingService(
  entitlements,
  // Lazy: `payments` is built below.
  {
    fundNow: (opts) => payments.fundNow(opts),
    fundRenewal: (opts) => payments.fundRenewal(opts),
  },
);

/**
 * Payments (PLAN §25): one service over the enabled gateways. Every wallet
 * short of funds asks it to charge the saved card (thunder-core's top-up
 * hook), so wiring it here covers every caller, scripts and tests included.
 */
export const payments: PaymentService = new PaymentService(
  [new StripeGateway()],
  rateLimiter,
);
Wallet.onInsufficientBalance = (request) => payments.coverShortfall(request);

/** Machine owners' money (PLAN §30.7): maturity, security, claims. */
export const earnings: EarningsService = new EarningsService(entitlements);

/** Disputes on rentals (PLAN §30.9), paid from the machine's money. */
export const disputes: DisputeService = new DisputeService(earnings);

/**
 * Rentals (PLAN §26, §30): requests, acceptance, partitions and traffic.
 * Billing calls its hooks when a rental is charged, renews, goes unpaid or ends.
 */
export const rentals: RentalService = new RentalService(billing, {
  fundNow: (opts) => payments.fundNow(opts),
}, earnings);
billing.rentals = rentals;
