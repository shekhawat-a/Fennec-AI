"use client";

export interface ProctorBrowserSupport {
  isSupported: boolean;
  browserName: string;
  isMobile: boolean;
  supportsMultiMonitorCheck: boolean;
  reason?: string;
}

interface NavigatorWithUserAgentData extends Navigator {
  userAgentData?: {
    brands?: Array<{ brand: string; version: string }>;
  };
}

const UNSUPPORTED_BROWSER_REASON =
  "Desktop Google Chrome, Microsoft Edge, or macOS Safari is required for AI-proctored interviews.";

/**
 * SSR-safe browser compatibility detector for local MediaPipe AI proctoring.
 * Allows Desktop Google Chrome, Microsoft Edge, and macOS Apple Safari; blocks Firefox, Opera, and mobile/tablet devices.
 */
export function detectProctorBrowser(): ProctorBrowserSupport {
  if (typeof navigator === "undefined") {
    return {
      isSupported: true,
      browserName: "Desktop Browser",
      isMobile: false,
      supportsMultiMonitorCheck: false,
    };
  }

  const nav = navigator as NavigatorWithUserAgentData;
  const ua = nav.userAgent || "";
  const isIpadDesktopMode =
    nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  if (isMobileUa || isIpadDesktopMode) {
    return {
      isSupported: false,
      browserName: isIpadDesktopMode ? "iPadOS Safari" : "Mobile Browser",
      isMobile: true,
      supportsMultiMonitorCheck: false,
      reason: UNSUPPORTED_BROWSER_REASON,
    };
  }

  const brands = nav.userAgentData?.brands;
  if (Array.isArray(brands) && brands.length > 0) {
    if (brands.some((b) => b.brand === "Microsoft Edge")) {
      return {
        isSupported: true,
        browserName: "Microsoft Edge",
        isMobile: false,
        supportsMultiMonitorCheck: true,
      };
    }

    const hasChromeBrand = brands.some((b) => b.brand === "Google Chrome");
    const hasOperaBrand =
      brands.some((b) => b.brand === "Opera") || /OPR\/|Opera/i.test(ua);
    if (hasChromeBrand && !hasOperaBrand) {
      return {
        isSupported: true,
        browserName: "Google Chrome",
        isMobile: false,
        supportsMultiMonitorCheck: true,
      };
    }
  }

  if (/Edg\//i.test(ua)) {
    return {
      isSupported: true,
      browserName: "Microsoft Edge",
      isMobile: false,
      supportsMultiMonitorCheck: true,
    };
  }

  if (
    /Chrome\//i.test(ua) &&
    !/OPR\/|Opera|Firefox\/|FxiOS\/|EdgA\/|EdgiOS\//i.test(ua)
  ) {
    return {
      isSupported: true,
      browserName: "Google Chrome",
      isMobile: false,
      supportsMultiMonitorCheck: true,
    };
  }

  if (
    /Safari\//i.test(ua) &&
    !/Chrome\/|Chromium\/|Edg\/|OPR\/|Opera|Firefox\/|CriOS\/|FxiOS\//i.test(
      ua
    )
  ) {
    return {
      isSupported: true,
      browserName: "Apple Safari",
      isMobile: false,
      supportsMultiMonitorCheck: false,
    };
  }

  if (/Firefox\//i.test(ua)) {
    return {
      isSupported: false,
      browserName: "Mozilla Firefox",
      isMobile: false,
      supportsMultiMonitorCheck: false,
      reason: UNSUPPORTED_BROWSER_REASON,
    };
  }

  if (/OPR\/|Opera/i.test(ua)) {
    return {
      isSupported: false,
      browserName: "Opera",
      isMobile: false,
      supportsMultiMonitorCheck: false,
      reason: UNSUPPORTED_BROWSER_REASON,
    };
  }

  return {
    isSupported: false,
    browserName: "Unsupported Browser",
    isMobile: false,
    supportsMultiMonitorCheck: false,
    reason: UNSUPPORTED_BROWSER_REASON,
  };
}
