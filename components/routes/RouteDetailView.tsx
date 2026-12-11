"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"

import type { GPXData } from "@/lib/types"
import type { RouteDetailsData } from "@/components/trail/ModalFormInfo"
import { DEFAULT_RACE_START_TIME } from "@/lib/weather/window"
import { RouteWorkspace } from "@/components/trail/RouteWorkspace"
import { useEntitlements } from "@/lib/entitlements"
import { useGuidedTour } from "@/components/trail/hooks/useGuidedTour"
import { GuidedTour } from "@/components/trail/GuidedTour"

const ModalFormInfo = dynamic(
  () =>
    import("@/components/trail/ModalFormInfo").then((mod) => mod.ModalFormInfo),
  { ssr: false }
)

interface RouteDetailViewProps {
  routeId: string
  routeName: string
  gpxData: GPXData
  raceDate?: string
  startTime?: string
  cutoffHours?: number | null
  runnerName?: string
  createdAt?: string
}

export function RouteDetailView({
  routeId,
  routeName,
  gpxData,
  raceDate,
  startTime: initialStartTime,
  cutoffHours: initialCutoffHours,
  runnerName,
}: RouteDetailViewProps) {
  const router = useRouter()
  const { user, can, isLoading: authLoading } = useEntitlements()
  const canPaceBasic = can("pace_basic")
  const [isEditingDetails, setIsEditingDetails] = useState(false)
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)
  const [routeDetails, setRouteDetails] = useState<RouteDetailsData>({
    raceName: routeName,
    raceDate: raceDate || "",
    startTime: initialStartTime || DEFAULT_RACE_START_TIME,
    cutoffHours: initialCutoffHours ?? null,
  })
  const [preEditDetails, setPreEditDetails] = useState<RouteDetailsData | null>(
    null
  )

  const handleOpenEditDetails = () => {
    setPreEditDetails(routeDetails)
    setIsEditingDetails(true)
  }

  const handleDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setPreEditDetails(null)
    setIsEditingDetails(false)
  }

  const handleDetailsCancel = () => {
    setIsEditingDetails(false)
    if (preEditDetails) {
      setRouteDetails(preEditDetails)
      setPreEditDetails(null)
    }
  }

  const tour = useGuidedTour({
    audience: user ? "registered" : "guest",
    phase: "analysis",
    hasPaceAccess: canPaceBasic,
    enabled: !authLoading && !isEditingDetails && !isShareModalOpen,
  })

  return (
    <div>
      <RouteWorkspace
        source="route_detail"
        gpxData={gpxData}
        routeId={routeId}
        routeName={routeName}
        runnerName={runnerName}
        routeDetails={routeDetails}
        onRouteDetailsChange={setRouteDetails}
        onOpenEditDetails={handleOpenEditDetails}
        onRouteDeleted={() => router.push("/routes")}
        onShareModalOpenChange={setIsShareModalOpen}
      />

      <ModalFormInfo
        isOpen={isEditingDetails}
        routeDetails={routeDetails}
        onChange={setRouteDetails}
        onSubmit={handleDetailsSubmit}
        onCancel={handleDetailsCancel}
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
    </div>
  )
}
