"use client"

import { memo, useState } from "react"
import { FeedbackModal } from "./FeedbackModal"
import { useI18n } from "@/lib/i18n/context"

interface FooterProps {
  runnerName?: string
}

export const Footer = memo(function Footer({ runnerName }: FooterProps) {
  const { t } = useI18n()
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)

  return (
    <footer className="mt-12 rounded-2xl border border-border bg-secondary/70 px-6 py-7 text-center">
      <p className="body-base text-muted-foreground italic">
        {t("footer.tagline")}
      </p>
      <div className="mt-3 flex flex-col items-center gap-1">
        <p className="body-sm text-muted-foreground">
          {t("footer.feedbackPrompt")}{" "}
          <button
            type="button"
            onClick={() => setIsFeedbackOpen(true)}
            className="cursor-pointer font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {t("footer.feedbackAction")}
          </button>
        </p>
        <p className="body-sm text-muted-foreground">
          © {new Date().getFullYear()} by{" "}
          <a
            href="https://instagram.com/ilhamontrail"
            className="cursor-pointer font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            @ilhamontrail
          </a>
        </p>
      </div>

      <FeedbackModal
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        runnerName={runnerName}
      />
    </footer>
  )
})
