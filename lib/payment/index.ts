import { env } from "../env"
import { mayarProvider } from "./mayar"
import { midtransProvider } from "./midtrans"
import type {
  CheckoutSessionResult,
  CreateCheckoutInput,
  PaymentProvider,
  PaymentProviderName,
} from "./types"

export type {
  CheckoutMode,
  CheckoutSessionResult,
  CreateCheckoutInput,
  PaymentProvider,
  PaymentProviderName,
} from "./types"

const PROVIDERS: Record<PaymentProviderName, PaymentProvider> = {
  midtrans: midtransProvider,
  mayar: mayarProvider,
}

export function getPaymentProvider(
  override?: PaymentProviderName
): PaymentProvider {
  const name = override ?? env().PAYMENT_PROVIDER
  return PROVIDERS[name]
}

export async function createCheckoutSession(
  input: CreateCheckoutInput,
  providerOverride?: PaymentProviderName
): Promise<CheckoutSessionResult> {
  return getPaymentProvider(providerOverride).createCheckout(input)
}
