"use client";

import { useEffect } from "react";

import { isStandaloneApp } from "@/lib/auth-token";
import { followFieldViewport } from "@/lib/field-viewport";

/**
 * The phone app's frame, kept current while the field app is open (JB361,
 * 客户 12-07 事项 14). See `followFieldViewport` in `lib/field-viewport`:
 * full screen with safe areas in the Home Screen app, the browser's own bars
 * in a tab, the chat room sized to what is visible, and the bottom bar put
 * away while the keyboard is up.
 */
export function FieldViewport() {
  useEffect(() => followFieldViewport(window, document, isStandaloneApp()), []);
  return null;
}
