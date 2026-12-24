"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { VisitDay } from "@/lib/visits";

// Visits per day as a line, from the first day counted (or 30 days back) to today.

const HEIGHT = 220;
const TOP = 12;
const BOTTOM = 26;
const RIGHT = 10;
const TOOLTIP = 185; // about as wide as the hover box gets
const PLOT_BOTTOM = HEIGHT - BOTTOM;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function dayLabel(date: string) {
  const [, month, day] = date.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

// Whole-number ticks from 0 to just past the highest day
function yTicks(max: number) {
  const target = Math.max(max, 4);
  let step = 1;
  for (let power = 1; target / step > 4; power *= 10) {
    step = [1, 2, 5, 10].map((n) => n * power).find((n) => target / n <= 4) ?? step;
  }
  const count = Math.ceil(target / step);
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

const plural = (count: number, word: string) => `${count.toLocaleString("en-CA")} ${word}${count === 1 ? "" : "s"}`;

export default function VisitsChart({ days, today }: { days: VisitDay[]; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [selected, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const last = days.length - 1;
  const active = selected === null ? null : Math.min(selected, last);
  const ticks = yTicks(Math.max(0, ...days.map((day) => day.visits)));
  const top = ticks[ticks.length - 1];
  const left = 14 + top.toLocaleString("en-CA").length * 7;
  const plot = width - left - RIGHT;
  // a single day sits in the middle
  const x = (i: number) => left + (last > 0 ? i / last : 0.5) * plot;
  const y = (visits: number) => PLOT_BOTTOM - (visits / top) * (PLOT_BOTTOM - TOP);

  const points = days.map((day, i) => `${x(i)},${y(day.visits)}`);
  const line = points.length > 1 ? `M${points.join("L")}` : "";
  const area = line && `${line}L${x(last)},${PLOT_BOTTOM}L${x(0)},${PLOT_BOTTOM}Z`;
  // first, last and a few evenly spaced days between, as many as fit
  const gaps = Math.min(last, width < 480 ? 2 : 4);
  const xLabels = gaps > 0 ? Array.from({ length: gaps + 1 }, (_, i) => Math.round((i * last) / gaps)) : [0];

  function readout(i: number) {
    const day = days[i];
    const when = day.date === today ? "today so far" : dayLabel(day.date);
    return { value: plural(day.visits, "visit"), detail: `${when} · ${plural(day.views, "page view")}` };
  }

  const clamp = (i: number) => Math.min(last, Math.max(0, i));

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const i = Math.round(((at - left) / plot) * last);
    setActive(clamp(i));
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const from = active ?? last;
    const to = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setActive(clamp(to));
  }

  const shown = active === null ? null : readout(active);
  const described = readout(active ?? last);

  return (
    <figure className="mt-6">
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="visits per day, use the arrow keys to read each day"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={active ?? last}
        aria-valuetext={`${described.value}, ${described.detail}`}
        className="relative touch-pan-y outline-offset-4 focus-visible:outline-2 focus-visible:outline-neutral-900"
        style={{ height: HEIGHT }}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setActive(null)}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setActive((i) => i ?? last);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} className="block" aria-hidden="true">
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={left}
                  x2={width - RIGHT}
                  y1={y(tick)}
                  y2={y(tick)}
                  className={tick === 0 ? "stroke-neutral-300" : "stroke-neutral-200"}
                />
                <text x={left - 8} y={y(tick) + 4} textAnchor="end" className="fill-neutral-500 text-xs tabular-nums">
                  {tick.toLocaleString("en-CA")}
                </text>
              </g>
            ))}
            {xLabels.map((i) => (
              <text
                key={i}
                x={x(i)}
                y={HEIGHT - 6}
                textAnchor={last === 0 ? "middle" : i === 0 ? "start" : i === last ? "end" : "middle"}
                className="fill-neutral-500 text-xs"
              >
                {i === last ? "today" : dayLabel(days[i].date)}
              </text>
            ))}

            {area && <path d={area} className="fill-neutral-900/10" />}
            {line && (
              <path d={line} className="fill-none stroke-neutral-900" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            )}
            {active !== null && (
              <line x1={x(active)} x2={x(active)} y1={TOP} y2={PLOT_BOTTOM} className="stroke-neutral-400" />
            )}
            <circle cx={x(last)} cy={y(days[last].visits)} r={4} className="fill-neutral-900 stroke-white" strokeWidth={2} />
            {active !== null && (
              <circle cx={x(active)} cy={y(days[active].visits)} r={5} className="fill-neutral-900 stroke-white" strokeWidth={2} />
            )}
          </svg>
        )}
        {active !== null && shown && (
          <div
            className="pointer-events-none absolute top-0 border border-neutral-300 bg-white px-3 py-2 whitespace-nowrap"
            // beside the crosshair, on the roomier side, and not past the chart's left edge on a phone
            style={
              x(active) > width / 2
                ? { right: Math.min(width - x(active) + 10, width - TOOLTIP) }
                : { left: x(active) + 10 }
            }
            aria-hidden="true"
          >
            <p className="text-sm font-semibold text-neutral-900">{shown.value}</p>
            <p className="text-xs text-neutral-500">{shown.detail}</p>
          </div>
        )}
      </div>

      <details className="mt-3 text-sm text-neutral-500">
        <summary className="w-fit cursor-pointer transition-colors hover:text-neutral-900">see it as a table</summary>
        <div className="mt-3 max-h-72 overflow-y-auto border-y border-neutral-200" data-lenis-prevent>
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-white text-xs text-neutral-500">
              <tr>
                <th scope="col" className="py-2 font-medium">day</th>
                <th scope="col" className="py-2 text-right font-medium">visits</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">page views</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((day) => (
                <tr key={day.date} className="border-t border-neutral-200">
                  <th scope="row" className="py-2 font-normal text-neutral-800">
                    {day.date === today ? "today so far" : dayLabel(day.date)}
                  </th>
                  <td className="py-2 text-right text-neutral-800">{day.visits.toLocaleString("en-CA")}</td>
                  <td className="py-2 pr-3 text-right">{day.views.toLocaleString("en-CA")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
