export type TourAudience = "guest" | "registered"
export type TourPhase = "empty" | "analysis"

export interface TourStep {
  id: string
  /** Comma-separated CSS selectors; the first visible match is highlighted. */
  targetSelector: string
  titleKey: string
  descriptionKey: string
  placement?: "top" | "bottom" | "auto"
}

const GUEST_EMPTY_STEPS: TourStep[] = [
  {
    id: "guest-upload",
    targetSelector: '[data-tour="upload-card"]',
    titleKey: "tour.shared.upload.title",
    descriptionKey: "tour.shared.upload.desc",
    placement: "bottom",
  },
  {
    id: "guest-auth",
    targetSelector: '[data-tour="header-auth"], [data-tour="mobile-nav-auth"]',
    titleKey: "tour.guest.empty.auth.title",
    descriptionKey: "tour.guest.empty.auth.desc",
    placement: "bottom",
  },
]

const GUEST_ANALYSIS_STEPS: TourStep[] = [
  {
    id: "guest-metrics",
    targetSelector: '[data-tour="route-metrics"]',
    titleKey: "tour.shared.metrics.title",
    descriptionKey: "tour.shared.metrics.desc",
    placement: "bottom",
  },
  {
    id: "guest-map",
    targetSelector: '[data-tour="map-view"]',
    titleKey: "tour.shared.map.title",
    descriptionKey: "tour.shared.map.desc",
    placement: "bottom",
  },
  {
    id: "guest-segments",
    targetSelector: '[data-tour="segment-list"]',
    titleKey: "tour.shared.segments.title",
    descriptionKey: "tour.shared.segments.desc",
    placement: "top",
  },
  {
    id: "guest-gradient",
    targetSelector: '[data-tour="gradient-distribution"]',
    titleKey: "tour.shared.gradient.title",
    descriptionKey: "tour.shared.gradient.desc",
    placement: "top",
  },
  {
    id: "guest-locked",
    targetSelector: '[data-tour="guest-locked-features"]',
    titleKey: "tour.guest.analysis.locked.title",
    descriptionKey: "tour.guest.analysis.locked.desc",
    placement: "top",
  },
]

const REGISTERED_EMPTY_STEPS: TourStep[] = [
  {
    id: "registered-upload",
    targetSelector: '[data-tour="upload-card"]',
    titleKey: "tour.shared.upload.title",
    descriptionKey: "tour.shared.upload.desc",
    placement: "bottom",
  },
  {
    id: "registered-routes",
    targetSelector: '[data-tour="nav-menu"], [data-tour="nav-routes"], [data-tour="mobile-nav-routes"]',
    titleKey: "tour.registered.empty.routes.title",
    descriptionKey: "tour.registered.empty.routes.desc",
    placement: "bottom",
  },
]

const REGISTERED_ANALYSIS_BASE_STEPS: TourStep[] = [
  {
    id: "registered-metrics",
    targetSelector: '[data-tour="route-metrics"]',
    titleKey: "tour.shared.metrics.title",
    descriptionKey: "tour.shared.metrics.desc",
    placement: "bottom",
  },
  {
    id: "registered-map",
    targetSelector: '[data-tour="map-view"]',
    titleKey: "tour.shared.map.title",
    descriptionKey: "tour.shared.map.desc",
    placement: "bottom",
  },
  {
    id: "registered-segments",
    targetSelector: '[data-tour="segment-list"]',
    titleKey: "tour.shared.segments.title",
    descriptionKey: "tour.shared.segments.desc",
    placement: "top",
  },
  {
    id: "registered-gradient",
    targetSelector: '[data-tour="gradient-distribution"]',
    titleKey: "tour.shared.gradient.title",
    descriptionKey: "tour.shared.gradient.desc",
    placement: "top",
  },
]

const REGISTERED_FINISH_TIME_STEP: TourStep = {
  id: "registered-finish-time",
  targetSelector: '[data-tour="finish-time-estimator"]',
  titleKey: "tour.registered.analysis.finishTime.title",
  descriptionKey: "tour.registered.analysis.finishTime.desc",
  placement: "top",
}

const REGISTERED_PRO_TEASER_STEP: TourStep = {
  id: "registered-pro-teaser",
  targetSelector: '[data-tour="pro-features-teaser"]',
  titleKey: "tour.registered.analysis.proTeaser.title",
  descriptionKey: "tour.registered.analysis.proTeaser.desc",
  placement: "top",
}

const REGISTERED_WEATHER_STEP: TourStep = {
  id: "registered-weather",
  targetSelector: '[data-tour="weather-forecast"]',
  titleKey: "tour.registered.analysis.weather.title",
  descriptionKey: "tour.registered.analysis.weather.desc",
  placement: "top",
}

export interface GetTourStepsOptions {
  hasPaceAccess?: boolean
}

export function getTourSteps(
  audience: TourAudience,
  phase: TourPhase,
  options?: GetTourStepsOptions
): TourStep[] {
  if (audience === "guest") {
    return phase === "empty" ? GUEST_EMPTY_STEPS : GUEST_ANALYSIS_STEPS
  }
  if (phase === "empty") {
    return REGISTERED_EMPTY_STEPS
  }
  const trailingSteps = options?.hasPaceAccess
    ? [REGISTERED_FINISH_TIME_STEP, REGISTERED_WEATHER_STEP]
    : [REGISTERED_WEATHER_STEP, REGISTERED_PRO_TEASER_STEP]
  return [...REGISTERED_ANALYSIS_BASE_STEPS, ...trailingSteps]
}
