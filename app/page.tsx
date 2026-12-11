"use client"

import { useState, useCallback } from "react"
import dynamic from "next/dynamic"
import { AnimatePresence } from "framer-motion"

import type { Waypoint } from "@/lib/types"
import { useGPXParser } from "@/lib/use-gpx-parser"
import { DEFAULT_RACE_START_TIME } from "@/lib/weather/window"

import { Header } from "@/components/trail/Header"
import { EmptyState } from "@/components/trail/EmptyState"
import { RouteWorkspace } from "@/components/trail/RouteWorkspace"

import { useRunnerSession } from "@/components/trail/hooks/useRunnerSession"
import { useRouteUpload } from "@/components/trail/hooks/useRouteUpload"
import { usePendingRouteSave } from "@/components/trail/hooks/usePendingRouteSave"
import { useGuidedTour } from "@/components/trail/hooks/useGuidedTour"
import { GuidedTour } from "@/components/trail/GuidedTour"
import { useI18n } from "@/lib/i18n/context"
import { useEntitlements } from "@/lib/entitlements"

const ModalFormInfo = dynamic(
  () =>
    import("@/components/trail/ModalFormInfo").then((mod) => mod.ModalFormInfo),
  { ssr: false }
)

const SessionNameModal = dynamic(
  () =>
    import("@/components/trail/SessionNameModal").then(
      (mod) => mod.SessionNameModal
    ),
  { ssr: false }
)

const noopWaypointsLoaded = () => {}

export default function Home() {
  const { t } = useI18n()
  const { user, can, isLoading: authLoading } = useEntitlements()
  const canPaceBasic = can("pace_basic")
  const { parse: parseGPX } = useGPXParser()
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)

  const {
    sessionRunnerName,
    showSessionModal,
    canUpload,
    handleSessionNameSubmit,
  } = useRunnerSession()

  const {
    isSaving,
    savedRouteId,
    saveMessage,
    saveError,
    setSaveMessage,
    setSaveError,
    saveRoute,
    clearSavedRoute,
  } = usePendingRouteSave()

  const handleResetOnNewUpload = useCallback(() => {
    clearSavedRoute(false)
  }, [clearSavedRoute])

  const {
    gpxData,
    fileName,
    rawGpxContent,
    error,
    setError,
    routeDetails,
    setRouteDetails,
    showDetailsModal,
    openEditDetailsModal,
    isSubmittingDetails,
    isParsingGPX,
    handleFileLoaded,
    handleDetailsSubmit,
    handleDetailsCancel,
  } = useRouteUpload({
    parseGPX,
    sessionRunnerName,
    canUpload,
    onWaypointsLoaded: noopWaypointsLoaded,
    onResetInteractions: handleResetOnNewUpload,
  })

  const effectiveStartTime = routeDetails.startTime || DEFAULT_RACE_START_TIME
  const resolvedRouteName =
    routeDetails.raceName ||
    (fileName ? fileName.replace(/\.gpx$/i, "") : t("home.defaultRouteName"))

  const handleSaveNewRoute = useCallback(
    async (waypoints: Waypoint[]) => {
      if (!rawGpxContent) return
      const res = await saveRoute({
        gpxContent: rawGpxContent,
        fileName: fileName || "route.gpx",
        raceName: routeDetails.raceName || fileName || t("pendingSave.defaultRouteName"),
        raceDate: routeDetails.raceDate,
        startTime: effectiveStartTime,
        cutoffHours: routeDetails.cutoffHours,
        runnerName: sessionRunnerName,
        waypoints,
      })

      if (res?.needsAuth) {
        window.location.href = "/login"
      }
    },
    [
      rawGpxContent,
      saveRoute,
      fileName,
      routeDetails.raceName,
      routeDetails.raceDate,
      routeDetails.cutoffHours,
      effectiveStartTime,
      sessionRunnerName,
      t,
    ]
  )

  const tour = useGuidedTour({
    audience: user ? "registered" : "guest",
    phase: gpxData ? "analysis" : "empty",
    hasPaceAccess: canPaceBasic,
    enabled:
      !authLoading &&
      !showSessionModal &&
      !showDetailsModal &&
      !isShareModalOpen,
  })

  return (
    <div className="min-h-screen bg-background pb-14 sm:pb-4">
      <Header />

      <main>
        <AnimatePresence mode="wait">
          {!gpxData ? (
            <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-14">
              <EmptyState
                sessionRunnerName={sessionRunnerName}
                onFileLoaded={handleFileLoaded}
                onError={setError}
                fileName={fileName}
                error={error}
                isLoading={isParsingGPX || isSubmittingDetails}
                uploadDisabled={!canUpload}
              />
            </div>
          ) : (
            <RouteWorkspace
              source="analyzer"
              gpxData={gpxData}
              routeId={savedRouteId}
              routeName={resolvedRouteName}
              fileName={fileName}
              runnerName={sessionRunnerName}
              routeDetails={routeDetails}
              onRouteDetailsChange={setRouteDetails}
              onOpenEditDetails={openEditDetailsModal}
              onSaveNewRoute={handleSaveNewRoute}
              onRouteDeleted={() => clearSavedRoute(true)}
              isSavingNewRoute={isSaving}
              externalSaveMessage={saveMessage}
              onDismissExternalSaveMessage={() => setSaveMessage(null)}
              externalSaveError={saveError}
              onDismissExternalSaveError={() => setSaveError(null)}
              uploadCardProps={{
                onFileLoaded: handleFileLoaded,
                onError: setError,
                fileName,
                fileSizeBytes: rawGpxContent
                  ? new Blob([rawGpxContent]).size
                  : undefined,
                error,
                isLoading: isParsingGPX || isSubmittingDetails,
                disabled: !canUpload,
              }}
              onShareModalOpenChange={setIsShareModalOpen}
            />
          )}
        </AnimatePresence>

        {/* Route Details Modal */}
        <ModalFormInfo
          isOpen={showDetailsModal}
          routeDetails={routeDetails}
          onChange={setRouteDetails}
          onSubmit={handleDetailsSubmit}
          isSubmitting={isSubmittingDetails}
          onCancel={handleDetailsCancel}
        />

        <SessionNameModal
          isOpen={showSessionModal}
          onSubmit={handleSessionNameSubmit}
        />

        <GuidedTour
          isOpen={tour.isOpen}
          audience={tour.audience}
          stepIndex={tour.stepIndex}
          totalSteps={tour.steps.length}
          currentStep={tour.currentStep}
          onNext={tour.nextStep}
          onPrev={tour.prevStep}
          onClose={tour.closeTour}
        />
      </main>
    </div>
  )
}
