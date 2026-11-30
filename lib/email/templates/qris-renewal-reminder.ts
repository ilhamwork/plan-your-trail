import type { EmailTemplateResult } from "./auth-emails"

export interface QrisRenewalReminderParams {
  name?: string
  periodEnd: Date
  daysRemaining: number
  renewUrl: string
}

function formatIdDate(d: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d)
}

/**
 * Indonesian transactional email reminder sent H-3 before Pro QRIS subscription expiry.
 */
export function getQrisRenewalReminderTemplate({
  name,
  periodEnd,
  daysRemaining,
  renewUrl,
}: QrisRenewalReminderParams): EmailTemplateResult {
  const greeting = name ? `Halo ${name},` : "Halo,"
  const endStr = formatIdDate(periodEnd)
  const subject = `Masa aktif PlanYourTrail Pro berakhir dalam ${daysRemaining} hari`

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
      <p style="color: #4B5563; font-size: 13px; margin: 0;">Pengingat Perpanjangan Langganan</p>
    </div>

    <p style="font-size: 15px; line-height: 22px; margin-bottom: 12px;">${greeting}</p>
    <p style="font-size: 14px; line-height: 22px; color: #374151; margin-bottom: 16px;">
      Masa aktif akun <strong>PlanYourTrail Pro</strong> kamu akan berakhir pada <strong>${endStr}</strong> (${daysRemaining} hari lagi).
    </p>
    <p style="font-size: 14px; line-height: 22px; color: #374151; margin-bottom: 24px;">
      Karena pembayaran QRIS bersifat prabayar (tidak memotong saldo otomatis), kamu bisa memperpanjang langsung dengan QRIS Rp 29.900 untuk 30 hari ke depan agar akses seluruh rute tersimpan, estimasi cutoff, cuaca per jam, dan fitur Pro lainnya tetap aktif tanpa jeda.
    </p>

    <div style="text-align: center; margin: 28px 0;">
      <a href="${renewUrl}" style="background-color: #1B4332; color: #FAF6F1; padding: 12px 28px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px; display: inline-block;">
        Perpanjang Pro via QRIS (Rp 29.900)
      </a>
    </div>

    <p style="font-size: 12px; line-height: 18px; color: #6B7280; margin-bottom: 16px;">
      Catatan: Jika kamu tidak memperpanjang, akun akan kembali ke paket Free. Seluruh rute tersimpan kamu tetap aman tersimpan di server kami (rute di luar 3 rute terbaru akan diarsipkan sementara dan otomatis aktif kembali kapan pun kamu upgrade ke Pro).
    </p>

    <hr style="border: none; border-top: 1px solid #E5E7EB; margin: 24px 0;" />
    <p style="font-size: 12px; color: #6B7280; margin: 0;">
      Tim PlanYourTrail.run
    </p>
  </div>
</body>
</html>
  `.trim()

  const text = `
${greeting}

Masa aktif PlanYourTrail Pro kamu akan berakhir pada ${endStr} (${daysRemaining} hari lagi).
Perpanjang 30 hari lagi dengan QRIS Rp 29.900 di: ${renewUrl}

Jika belum diperpanjang, seluruh rute tersimpan kamu tetap aman (rute di luar 3 terbaru akan diarsipkan sementara hingga kamu upgrade kembali).

Tim PlanYourTrail.run
  `.trim()

  return { subject, html, text }
}
