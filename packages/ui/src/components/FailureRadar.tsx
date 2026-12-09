"use client";

import React from "react";
import {
  XCircle,
  CheckCircle2,
  ChevronRight,
  CircleSlash,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { THEME, alpha, TestResult } from "../lib/utils";

interface TestCase {
  title: string;
  status: string;
  results?: TestResult[];
}

interface Props {
  tests: TestCase[];
  runId: string;
}

export default function FailureRadar({ tests, runId }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const allFailedTests = tests
    .filter((t) => t.status === "failed" || t.status === "unexpected")
    .map((t) => ({
      title: t.title,
      status: t.status,
    }));

  const totalFailed = allFailedTests.length;
  const failedTests = allFailedTests.slice(0, 5);

  const hasFlakyTests = tests.some((t) => t.status === "flaky");

  const handleTestClick = (testTitle: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("id", runId);
    params.set("status", "failed");
    params.set("test", testTitle);
    router.push(`/details?${params.toString()}`);
  };

  const handleCardClick = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("id", runId);
    params.set("status", "failed");
    router.push(`/details?${params.toString()}`);
  };

  const headerIconStyle =
    totalFailed === 0
      ? {
          backgroundColor: `${alpha(THEME.colors.passed, 0x15)}`,
          color: THEME.colors.passed,
        }
      : {
          backgroundColor: `${alpha(THEME.colors.failed, 0x15)}`,
          color: THEME.colors.failed,
        };

  return (
    <div
      onClick={handleCardClick}
      className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-100 shadow-sm hover:border-(--qa-primary)/20 hover:shadow-md transition-all h-[350px] flex flex-col justify-between group cursor-pointer"
      title="Voir les détails des scénarios en échec"
    >
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors"
            style={headerIconStyle}
          >
            <XCircle size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800 leading-tight">
              Scénarios en échec
            </h3>
            <p className="text-[10px] text-slate-400 font-mono font-bold mt-0.5">
              {totalFailed === 0
                ? "0 échec détecté"
                : `${totalFailed} ${
                    totalFailed > 1 ? "échecs détectés" : "échec détecté"
                  }`}
            </p>
          </div>
        </div>
        <ArrowUpRight
          size={14}
          className="text-slate-300 group-hover:text-(--qa-primary) transition-colors"
        />
      </div>

      {/* Body */}
      {tests.length === 0 ? (
        <div className="my-auto flex flex-col items-center justify-center text-center py-3 px-2">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center mb-2.5"
            style={{
              backgroundColor: `${THEME.colors.slate[100]}`,
              color: THEME.colors.slate[400],
            }}
          >
            <CircleSlash size={20} />
          </div>
          <p className="text-sm font-bold text-slate-700">Aucune donnée</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Aucun test pour ce projet
          </p>
        </div>
      ) : failedTests.length > 0 ? (
        <div className="my-auto flex flex-col gap-2 py-2 overflow-y-auto max-h-[220px]">
          {failedTests.map((test, i) => (
            <div
              key={i}
              onClick={(e) => {
                e.stopPropagation();
                handleTestClick(test.title);
              }}
              className="flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold transition-all hover:brightness-95 cursor-pointer"
              style={{
                backgroundColor: `${alpha(THEME.colors.failed, 0x12)}`,
                borderColor: `${alpha(THEME.colors.failed, 0x30)}`,
                color: THEME.colors.failed,
              }}
            >
              <span className="flex items-center gap-2 min-w-0 mr-2 truncate">
                <XCircle
                  size={14}
                  style={{ color: THEME.colors.failed }}
                  className="shrink-0"
                />
                <span className="truncate">
                  {test.title.replace(/@[\w-]+/g, "").trim()}
                </span>
              </span>
              <ChevronRight
                size={13}
                style={{ color: THEME.colors.failed }}
                className="shrink-0"
              />
            </div>
          ))}
        </div>
      ) : hasFlakyTests ? (
        <div className="my-auto flex flex-col items-center justify-center text-center py-3 px-2">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center mb-2.5"
            style={{
              backgroundColor: `${alpha(THEME.colors.flaky, 0x15)}`,
              color: THEME.colors.flaky,
            }}
          >
            <AlertCircle size={20} />
          </div>
          <p className="text-sm font-bold text-slate-800 leading-snug">
            Aucun échec
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            Des instabilités sont présentes
          </p>
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center justify-center text-center py-3 px-2">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center mb-2.5"
            style={{
              backgroundColor: `${alpha(THEME.colors.passed, 0x15)}`,
              color: THEME.colors.passed,
            }}
          >
            <CheckCircle2 size={20} />
          </div>
          <p className="text-sm font-bold text-slate-800 leading-snug">
            Tout est au vert
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            Aucun scénario en échec
          </p>
        </div>
      )}

      {/* Footer */}
      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-slate-400 group-hover:text-(--qa-primary) transition-colors">
        <span>Voir les détails des échecs</span>
        <ArrowRight
          size={12}
          className="group-hover:translate-x-0.5 transition-transform"
        />
      </div>
    </div>
  );
}
