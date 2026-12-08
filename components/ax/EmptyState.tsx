"use client";

import Link from "next/link";
import React from "react";

/* 빈 상태 (v19) — '실데이터만' 모드에서 처음 들어온 화면이 비어 보이지 않고 다음 행동을 알려 준다 */
export function EmptyState({
  icon = "○",
  title,
  desc,
  actions = [],
  testId,
}: {
  icon?: string;
  title: string;
  desc: string;
  actions?: ({ label: string; href: string; primary?: boolean } | { label: string; onClick: () => void; primary?: boolean })[];
  testId?: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-8 text-center" data-testid={testId ?? "empty-state"}>
      <p className="text-3xl" aria-hidden>{icon}</p>
      <p className="mt-2 font-bold text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{desc}</p>
      {actions.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {actions.map((a) =>
            "href" in a ? (
              <Link key={a.label} href={a.href} className={`tap btn btn-sm ${a.primary ? "btn-primary" : "btn-ghost"}`}>{a.label}</Link>
            ) : (
              <button key={a.label} type="button" onClick={a.onClick} className={`tap btn btn-sm ${a.primary ? "btn-primary" : "btn-ghost"}`}>{a.label}</button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
