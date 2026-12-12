"use client";

import { useAuth } from "@/components/providers/auth-provider";

/**
 * The signed-in person's portal, or undefined where nobody is signed in (a
 * test, a preview without the provider) - for words that differ by side
 * (JB405: a builder's 回收订单 is the recycler's 废料订单), never for access.
 */
export function useSignedInPortal(): string | undefined {
  try {
    return useAuth().user?.portal;
  } catch {
    return undefined;
  }
}
