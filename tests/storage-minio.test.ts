import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  putObject,
  getObject,
  deleteObject,
  signedUrl,
  _setStorageBackendForTesting,
  createInMemoryStorage,
} from "@/lib/storage"
import { _resetEnvForTesting } from "@/lib/env"
import { TIER_LIMITS } from "@/lib/entitlements/config"
import { limits } from "@/lib/entitlements/can"

describe("P4: MinIO S3 Storage Config, 20MB Pro Limit & Waypoint Limits", () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    _setStorageBackendForTesting(null)
    _resetEnvForTesting()
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    _setStorageBackendForTesting(null)
    _resetEnvForTesting()
  })

  it("supports MinIO S3 object lifecycle with gpx/{userId}/{routeId}.gpx.gz key format", async () => {
    const fakeMinio = createInMemoryStorage()
    _setStorageBackendForTesting(fakeMinio)

    const key = "gpx/usr-minio-1/route-abc-123.gpx.gz"
    const payload = new Uint8Array([31, 139, 8, 0, 1, 2, 3, 4])

    await putObject(key, payload, {
      contentType: "application/gpx+xml",
      contentEncoding: "gzip",
    })

    expect(fakeMinio.files.has(key)).toBe(true)
    const retrieved = await getObject(key)
    expect(retrieved).toEqual(payload)

    const url = await signedUrl(key, {
      expiresInSeconds: 300,
      downloadFilename: "rinjani-50k.gpx",
    })
    expect(url).toContain(key)
    expect(url).toContain("expires=300")
    expect(url).toContain("rinjani-50k.gpx")

    await deleteObject(key)
    expect(fakeMinio.files.has(key)).toBe(false)
  })

  it("validates MinIO S3 environment variables via env schema without R2 vars", async () => {
    process.env.S3_ENDPOINT = "http://minio:9000"
    process.env.S3_PUBLIC_URL = "http://localhost:9000"
    process.env.S3_ACCESS_KEY_ID = "minioadmin"
    process.env.S3_SECRET_ACCESS_KEY = "minioadmin"
    process.env.S3_BUCKET_NAME = "planyourtrail"
    process.env.S3_REGION = "us-east-1"
    process.env.S3_FORCE_PATH_STYLE = "true"
    delete process.env.R2_ACCOUNT_ID
    _resetEnvForTesting()

    const { env } = await import("@/lib/env")
    const parsed = env()
    expect(parsed.S3_ENDPOINT).toBe("http://minio:9000")
    expect(parsed.S3_FORCE_PATH_STYLE).toBe("true")
    expect(parsed.S3_BUCKET_NAME).toBe("planyourtrail")
  })

  it("enforces 5MB / 10MB / 50MB upload limits and 0 / 3 / unlimited custom waypoint limits per tier", () => {
    const MB = 1024 * 1024
    expect(TIER_LIMITS.anonymous.maxUploadBytes).toBe(5 * MB)
    expect(TIER_LIMITS.free.maxUploadBytes).toBe(10 * MB)
    expect(TIER_LIMITS.pro.maxUploadBytes).toBe(50 * MB)

    expect(limits(null)).toEqual({
      maxUploadBytes: 5 * MB,
      maxSavedRoutes: 0,
      maxCustomWaypoints: 0,
    })

    expect(
      limits({ id: "u-free", email: "f@test.com", plan: "free" })
    ).toEqual({
      maxUploadBytes: 10 * MB,
      maxSavedRoutes: 3,
      maxCustomWaypoints: 3,
    })

    expect(
      limits({ id: "u-pro", email: "p@test.com", plan: "pro" })
    ).toEqual({
      maxUploadBytes: 50 * MB,
      maxSavedRoutes: null,
      maxCustomWaypoints: null,
    })
  })
})
