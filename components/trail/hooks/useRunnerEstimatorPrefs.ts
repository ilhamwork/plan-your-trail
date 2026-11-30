"use client"

import { useState, useEffect, useCallback } from "react"
import type {
  EffortLevel,
  HeartRateInput,
  RunnerLevel,
} from "@/lib/pace/finish-time"

const STORAGE_KEY = "pyt_runner_estimator_v1"

const VALID_LEVELS: readonly RunnerLevel[] = [
  "beginner",
  "intermediate",
  "competitive",
]
const VALID_EFFORTS: readonly EffortLevel[] = ["low", "medium", "high"]

interface PersistedPrefs {
  runnerLevel?: string
  effortLevel?: EffortLevel
  hrInput?: HeartRateInput
}

export function useRunnerEstimatorPrefs() {
  const [runnerLevel, setRunnerLevelState] =
    useState<RunnerLevel>("intermediate")
  const [effortLevel, setEffortLevelState] = useState<EffortLevel>("medium")
  const [hrInput, setHrInputState] = useState<HeartRateInput>({
    age: null,
    maxHr: null,
    restingHr: null,
  })
  const [startTime, setStartTime] = useState("06:00")
  const [defaultStopMinutes, setDefaultStopMinutes] = useState(5)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedPrefs
        const normalizedLevel =
          parsed.runnerLevel === "recreational"
            ? "intermediate"
            : parsed.runnerLevel
        if (
          normalizedLevel &&
          VALID_LEVELS.includes(normalizedLevel as RunnerLevel)
        ) {
          setRunnerLevelState(normalizedLevel as RunnerLevel)
        }
        if (
          parsed.effortLevel &&
          VALID_EFFORTS.includes(parsed.effortLevel)
        ) {
          setEffortLevelState(parsed.effortLevel)
        }
        if (parsed.hrInput && typeof parsed.hrInput === "object") {
          setHrInputState({
            age:
              typeof parsed.hrInput.age === "number"
                ? parsed.hrInput.age
                : null,
            maxHr:
              typeof parsed.hrInput.maxHr === "number"
                ? parsed.hrInput.maxHr
                : null,
            restingHr:
              typeof parsed.hrInput.restingHr === "number"
                ? parsed.hrInput.restingHr
                : null,
          })
        }
      }
    } catch {
      // Ignore storage access or parse errors in restricted environments
    } finally {
      setHydrated(true)
    }
  }, [])

  const persist = useCallback(
    (next: {
      runnerLevel: RunnerLevel
      effortLevel: EffortLevel
      hrInput: HeartRateInput
    }) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Ignore quota / privacy errors
      }
    },
    []
  )

  const setRunnerLevel = useCallback(
    (next: RunnerLevel) => {
      setRunnerLevelState(next)
      if (hydrated) {
        persist({ runnerLevel: next, effortLevel, hrInput })
      }
    },
    [effortLevel, hrInput, hydrated, persist]
  )

  const setEffortLevel = useCallback(
    (next: EffortLevel) => {
      setEffortLevelState(next)
      if (hydrated) {
        persist({ runnerLevel, effortLevel: next, hrInput })
      }
    },
    [runnerLevel, hrInput, hydrated, persist]
  )

  const setHrInput = useCallback(
    (next: HeartRateInput) => {
      setHrInputState(next)
      if (hydrated) {
        persist({ runnerLevel, effortLevel, hrInput: next })
      }
    },
    [runnerLevel, effortLevel, hydrated, persist]
  )

  return {
    runnerLevel,
    setRunnerLevel,
    effortLevel,
    setEffortLevel,
    hrInput,
    setHrInput,
    startTime,
    setStartTime,
    defaultStopMinutes,
    setDefaultStopMinutes,
  }
}
