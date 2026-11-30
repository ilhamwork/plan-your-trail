import type { EmailTemplateResult } from "./auth-emails"

export interface QrisReceiptEmailParams {
  name?: string
  orderId: string
  amountIdr: number
  periodStart: Date
  periodEnd: Date
  accountUrl: string
}

function formatIdDate(d: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d)
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount)
}

/**
 * Indonesian transactional email receipt for successful Midtrans QRIS Pro payment.
 */
export function getQrisReceiptEmailTemplate({
  name,
  orderId,
  amountIdr,
  periodStart,
  periodEnd,
  accountUrl,
}: QrisReceiptEmailParams): EmailTemplateResult {
  const greeting = name ? `Halo ${name},` : "Halo,"
  const subject = `Kwitansi Pembayaran PlanYourTrail Pro — ${orderId}`
  const formattedAmount = formatIdr(amountIdr)
  const startStr = formatIdDate(periodStart)
  const endStr = formatIdDate(periodEnd)

  const html = `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #FAF6F1; color: #2D3436; padding: 24px; margin: 0;">
  <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; border: 1px solid #E5E7EB; padding: 32px;">
    <div style="margin-bottom: 24px; border-bottom: 2px solid #1B4332; padding-bottom: 16px;">
      <h2 style="color: #1B4332; margin: 0 0 4px 0; font-size: 20px;">PlanYourTrail Pro</h2>
      <p style="color: #4B5563; font-size: 13px; margin: 0;">Kwitansi Pembayaran QRIS Berhasil</p>
    </div>

    <p style="font-size: 15px; line-height: 22px; margin-bottom: 12px;">${greeting}</p>
    <p style="font-size: 14px; line-height: 22px; color: #374151; margin-bottom: 20px;">
      Terima kasih! Pembayaran QRIS kamu telah kami terima dan akun <strong>PlanYourTrail Pro</strong> kamu kini sudah aktif.
    </p>

    <table style="width: 100%; border-collapse: collapse; background-color: #FAF6F1; border-radius: 12px; margin-bottom: 24px; font-size: 13px;">
      <tr>
        <td style="padding: 10px 14px; color: #4B5563;">Nomor Order</td>
        <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #111827;">${orderId}</td>
      </tr>
      <tr>
        <td style="padding: 10px 14px; color: #4B5563;">Metode Pembayaran</td>
        <td style="padding: 10px 14px; text-align: right; font-weight: 600; color: #111827;">QRIS</td>
      </tr>
      <tr>
        <td style="padding: 10px 14px; color: #4B5563;">Total Dibayar</td>
        <td style="padding: 10px 14px; text-align: right; font-weight: 700; color: #1B4332;">${formattedAmount}</td>
      </tr>
      <tr>
        <td style="padding: 10px 14px; color: #4B5563;">Masa Aktif</td>
        <td style="padding: 10px 14px; text-align: right; font-weight: 600; color: #111827;">${startStr} – ${endStr}</td>
      </tr>
    </table>

    <p style="font-size: 14px; line-height: 22px; color: #374151; margin-bottom: 24px;">
      Sekarang kamu bisa menggunakan seluruh fitur Pro: estimasi cutoff per pos, prakiraan cuaca per jam, catatan nutrisi &amp; perlengkapan, ekspor Race Brief PDF, tautan publik rute, komparasi rute, upload GPX hingga 20 MB, serta rute dan waypoint tanpa batas.
    </p>

    <div style="text-align: center; margin: 28px 0;">
      <a href="${accountUrl}" style="background-color: #1B4332; color: #FAF6F1; padding: 12px 28px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px; display: inline-block;">
        Lihat Status Langganan
      </a>
    </div>

    <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 24px 0;" />
    <p style="font-size: 12px; color: #6B7280; margin: 0;">
      Selamat mempersiapkan race berikutnya — Tim PlanYourTrail.run
    </p>
  </div>
</body>
</html>
  `.trim()

  const text = `
${greeting}

Terima kasih! Pembayaran QRIS kamu sebesar ${formattedAmount} (Order: ${orderId}) telah diterima.
Status PlanYourTrail Pro kamu aktif mulai ${startStr} hingga ${endStr}.

Lihat status langganan kamu di: ${accountUrl}

Selamat berlari!
Tim PlanYourTrail.run
  `.trim()

  return { subject, html, text }
}
