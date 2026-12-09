"use client";

import { createContext, useContext } from "react";

/** True inside a demo session (set by AppShell from the verified SSR session). */
export const DemoModeContext = createContext(false);
export const useDemoMode = () => useContext(DemoModeContext);
