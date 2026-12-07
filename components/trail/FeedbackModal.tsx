"use client"

import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, Send, MessageSquare, User, Mail, CheckCircle2 } from "lucide-react"
import { sendFeedbackAction } from "@/lib/feedback/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useI18n } from "@/lib/i18n/context"
import { trackEvent } from "@/lib/analytics/events"

interface FeedbackModalProps {
  isOpen: boolean
  onClose: () => void
  runnerName?: string
}

export function FeedbackModal({
  isOpen,
  onClose,
  runnerName,
}: FeedbackModalProps) {
  const { t } = useI18n()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [message, setMessage] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!message.trim()) return

    setIsSubmitting(true)
    setError(null)

    try {
      const result = await sendFeedbackAction({
        name: name.trim() || null,
        email: email.trim() || null,
        message: message.trim(),
        runnerName: runnerName || null,
      })

      if (!result.success) {
        throw new Error(result.error || "Failed to send feedback.")
      }

      trackEvent("feedback_submitted", { source: "feedback_modal" })
      setIsSuccess(true)
      // Reset form after a delay
      setTimeout(() => {
        setIsSuccess(false)
        setName("")
        setEmail("")
        setMessage("")
        onClose()
      }, 3000)
    } catch (err) {
      console.error("Feedback submission error:", err)
      setError(t("feedback.errorMsg"))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-2000 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
          >
            <div className="bg-[#1B4332] p-4 text-white">
              <div className="flex items-center justify-between">
                <h3 className="heading-3 flex items-center gap-2 text-white">
                  <MessageSquare className="h-5 w-5" />
                  {t("feedback.title")}
                </h3>
                <button
                  onClick={onClose}
                  aria-label={t("common.close")}
                  className="cursor-pointer rounded-full p-1 transition-colors hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="p-5">
              {isSuccess ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex flex-col items-center py-6 text-center"
                >
                  <CheckCircle2 className="mb-3 h-12 w-12 text-emerald-500" />
                  <p className="font-bold text-primary">{t("feedback.thankYou")}</p>
                  <p className="text-sm text-muted-foreground">
                    {t("feedback.sentDesc")}
                  </p>
                </motion.div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                      {t("feedback.nameLabel")}
                    </label>
                    <div className="relative">
                      <User className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t("feedback.namePlaceholder")}
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                      {t("feedback.emailLabel")}
                    </label>
                    <div className="relative">
                      <Mail className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t("feedback.emailPlaceholder")}
                        className="pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-muted-foreground">
                      {t("feedback.messageLabel")} <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={t("feedback.messagePlaceholder")}
                      rows={4}
                      className="w-full rounded-md border border-input bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground transition-all outline-none focus:border-primary focus:ring-1 focus:ring-ring"
                    />
                  </div>

                  {error && (
                    <p className="text-xs font-medium text-destructive">{error}</p>
                  )}

                  <Button
                    type="submit"
                    disabled={isSubmitting || !message.trim()}
                    className="w-full cursor-pointer bg-primary text-primary-foreground hover:opacity-90"
                  >
                    {isSubmitting ? (
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                    ) : (
                      <>
                        <Send className="mr-2 h-4 w-4" />
                        {t("feedback.submitBtn")}
                      </>
                    )}
                  </Button>
                </form>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
