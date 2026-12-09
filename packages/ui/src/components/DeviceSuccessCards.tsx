"use client";

import React from "react";
import { TestData } from "../lib/utils";
import { AndroidLogo, AppleLogo, ChromeLogo, FirefoxLogo, SafariLogo } from "./PlatformLogos";

const DEVICES = [
  { id: "chrome", label: "Chrome", logo: ChromeLogo },
  { id: "firefox", label: "Firefox", logo: FirefoxLogo },
  { id: "safari", label: "Safari", logo: SafariLogo },
  { id: "iphone", label: "iPhone", logo: AppleLogo },
  { id: "android", label: "Android", logo: AndroidLogo },
];

const PROJECT_COLORS = {
  success: "var(--qa-passed)",
  failure: "var(--qa-failed)",
  flaky: "var(--qa-flaky)",
};

interface Props {
  tests: TestData[];
}

export default function DeviceSuccessCards({ tests }: Props) {
  const deviceStats = DEVICES.map((device) => {
    const deviceTests = tests.filter((t) => {
      const p = (t.project || "").toLowerCase();
      if (device.id === "chrome") return p.includes("chrome") || p.includes("chromium");
      if (device.id === "firefox") return p.includes("firefox");
      if (device.id === "safari") return p.includes("safari") || p.includes("webkit");
      if (device.id === "iphone") return p.includes("iphone") || p.includes("ios");
      if (device.id === "android") return p.includes("android") || p.includes("pixel");
      return p.includes(device.id);
    });
    if (deviceTests.length === 0) return { ...device, percentage: null };

    const passed = deviceTests.filter(
      (t) => t.status === "passed" || t.status === "expected",
    ).length;
    const percentage = Math.round((passed / deviceTests.length) * 100);

    return { ...device, percentage, total: deviceTests.length };
  });

  return (
    <div className="flex flex-wrap gap-3">
      {deviceStats.map((device) => (
        <div
          key={device.id}
          className="bg-white px-4 py-2.5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3 transition-all hover:shadow-md group flex-1 min-w-[140px]"
        >
          <div className="w-8 h-8 flex items-center justify-center flex-shrink-0">
            <device.logo
              className={`w-7 h-7 transition-transform group-hover:scale-110 ${device.percentage === null ? "grayscale opacity-20" : ""}`}
            />
          </div>
          <div className="flex flex-col">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 leading-none mb-1">
              {device.label}
            </p>
            {device.percentage !== null ? (
              <div className="flex items-baseline gap-1.5">
                <span
                  className="text-sm font-bold leading-none"
                  style={{
                    color:
                      device.percentage > 80
                        ? PROJECT_COLORS.success
                        : device.percentage > 50
                          ? PROJECT_COLORS.flaky
                          : PROJECT_COLORS.failure,
                  }}
                >
                  {device.percentage}%
                </span>
                <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-tight leading-none">
                  {device.total} tests
                </span>
              </div>
            ) : (
              <span className="text-[11px] font-semibold text-slate-300 italic leading-none text-left">
                N/A
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
