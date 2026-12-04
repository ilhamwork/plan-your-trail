"use client"

import { useEffect, useState, use, useRef } from "react"
import { getInvoiceByIdAction, type InvoiceDetail } from "@/app/invoice/actions"
import { Header } from "@/components/trail/Header"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { ArrowLeft, Download, Pencil, Loader2 } from "lucide-react"
import { toPng } from "html-to-image"
import { computeInvoiceTotals, formatRupiah } from "@/lib/invoice/totals"

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function generateFileName(brand: string, date: string): string {
  const d = date ? new Date(date) : new Date()
  const month = MONTH_NAMES[d.getMonth()].toLowerCase()
  const year = d.getFullYear()
  const slug = (brand || 'client').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
  return `ilhamontrail-${slug}-${month}${year}`
}

export default function InvoicePreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const invoiceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    async function fetchInvoice() {
      try {
        const { data, error } = await getInvoiceByIdAction(id)

        if (error || !data) {
          console.error("Error fetching invoice:", error)
          return
        }
        setInvoice(data)
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    if (id) fetchInvoice()
  }, [id])

  const handleSave = async () => {
    if (!invoice || !invoiceRef.current) return
    setIsSaving(true)
    try {
      const isDark = document.documentElement.classList.contains('dark')
      const dataUrl = await toPng(invoiceRef.current, {
        quality: 1,
        pixelRatio: 2,
        backgroundColor: isDark ? '#161F1B' : '#ffffff',
      })
      const link = document.createElement('a')
      link.download = `${generateFileName(invoice.client_company, invoice.invoice_date)}.png`
      link.href = dataUrl
      link.click()
    } catch (err) {
      console.error('Failed to save invoice:', err)
    } finally {
      setIsSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!invoice) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Invoice not found.</p>
      </div>
    )
  }

  const {
    subtotal,
    taxPercentage: tax,
    taxAmount,
    total,
  } = computeInvoiceTotals(invoice.items, invoice.tax_percentage)

  return (
    <div className="min-h-screen bg-background print:bg-white">
      {/* Action Bar — hidden when printing */}
      <div className="print:hidden">
        <Header />
        <div className="mx-auto max-w-4xl px-4 py-4 flex items-center justify-between">
          <Link
            href="/invoice"
            className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="mr-1 h-4 w-4" />
            Back to Invoice List
          </Link>
          <div className="flex gap-2">
            <Link href={`/invoice/edit/${id}`}>
              <Button variant="outline">
                <Pencil className="mr-2 h-4 w-4" />
                Edit
              </Button>
            </Link>
            <Button onClick={handleSave} disabled={isSaving}>
              <Download className="mr-2 h-4 w-4" />
              {isSaving ? "Saving..." : "Save to Device"}
            </Button>
          </div>
        </div>
      </div>

      {/* Invoice Document */}
      <div className="mx-auto max-w-4xl px-4 pb-12">
        <div ref={invoiceRef} className="bg-card p-10 sm:p-16 border border-border shadow-sm rounded-xl print:bg-white print:text-gray-900">
          {/* Header */}
          <div className="flex justify-between items-start mb-14">
            <div>
              <h1 className="text-5xl font-black tracking-tighter text-primary mb-1">INVOICE</h1>
              <p className="text-muted-foreground font-medium text-lg">#{invoice.invoice_number}</p>
            </div>
            <div className="text-right">
              <h2 className="text-xl font-bold text-foreground">@ilhamontrail</h2>
              <p className="text-muted-foreground text-sm">ilhamontrail@gmail.com</p>
            </div>
          </div>

          {/* Bill To & Date */}
          <div className="flex justify-between items-start mb-12 pb-8 border-b border-border">
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-widest">Bill To</p>
              <h3 className="text-xl font-bold text-foreground">{invoice.client_company || "—"}</h3>
              {invoice.client_name && <p className="text-muted-foreground mt-0.5">{invoice.client_name}</p>}
              {invoice.client_address && <p className="text-muted-foreground text-sm mt-0.5">{invoice.client_address}</p>}
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-widest">Invoice Date</p>
              <p className="font-medium text-foreground">
                {new Date(invoice.invoice_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
          </div>

          {/* Items Table */}
          <div className="mb-10">
            <div className="grid grid-cols-[1fr_180px] gap-4 mb-3 px-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Description</p>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest text-right">Amount</p>
            </div>
            <div className="space-y-2">
              {invoice.items?.map((item) => (
                <div key={item.id} className="grid grid-cols-[1fr_180px] gap-4 p-4 bg-muted rounded-xl">
                  <p className="font-medium text-foreground">{item.description || "—"}</p>
                  <p className="font-medium text-foreground text-right">
                    {formatRupiah(item.amount)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="flex justify-end mb-16">
            <div className="w-72 space-y-3 p-6 bg-[#1B4332] text-white rounded-2xl">
              <div className="flex justify-between text-sm">
                <p className="text-white/70">Subtotal</p>
                <p>{formatRupiah(subtotal)}</p>
              </div>
              {tax > 0 && (
                <div className="flex justify-between text-sm">
                  <p className="text-white/70">Tax ({tax}%)</p>
                  <p>{formatRupiah(taxAmount)}</p>
                </div>
              )}
              <div className="flex justify-between items-center text-lg font-bold pt-3 border-t border-white/20">
                <p>Total</p>
                <p>{formatRupiah(total)}</p>
              </div>
            </div>
          </div>

          {/* Payment Info */}
          <div className="border-t border-border pt-8">
            <h4 className="font-bold text-foreground mb-3">Payment Information</h4>
            <p className="text-sm text-muted-foreground">Bank BCA</p>
            <p className="text-sm text-muted-foreground">Account Number: 5405173066</p>
            <p className="text-sm text-muted-foreground">Account Name: Mohamad Ilham Firdaus</p>
            <p className="text-xs text-muted-foreground mt-6 italic">Thank you for your business!</p>
          </div>
        </div>
      </div>
    </div>
  )
}
