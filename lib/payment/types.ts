export type PaymentProviderName = "midtrans" | "mayar"

export type CheckoutMode = "qris" | "redirect"

export interface CreateCheckoutInput {
  orderId: string
  amount: number
  customerEmail: string
  customerName?: string
  customerMobile?: string
  description?: string
  redirectUrl?: string
}

export interface CheckoutSessionResult {
  provider: PaymentProviderName
  mode: CheckoutMode
  orderId: string
  transactionId: string
  transactionStatus: string
  amount: number
  expiresAt: string
  qrCodeUrl?: string
  qrString?: string
  checkoutUrl?: string
  rawPayload: Record<string, unknown>
}

export interface PaymentProvider {
  readonly name: PaymentProviderName
  createCheckout(input: CreateCheckoutInput): Promise<CheckoutSessionResult>
}
