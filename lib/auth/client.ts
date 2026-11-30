"use client"

import { createAuthClient } from "better-auth/react"
import { customSessionClient } from "better-auth/client/plugins"
import type { auth } from "./better-auth"

export const authClient = createAuthClient({
  plugins: [customSessionClient<typeof auth>()],
  fetchOptions: {
    timeout: 15000,
  },
})

export const { signIn, signUp, signOut, useSession } = authClient
export { parseAuthError, withAuthTimeout } from "./errors"
