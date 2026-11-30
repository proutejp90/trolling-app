import { ArrowUp } from "lucide-react";
import type { HourRow } from "@/lib/forecast-view";
import { compassPoint, windFrom } from "@/lib/format";

/** The forecast hours as a table: the same numbers the chart and the hour strip draw. Every chart keeps its table. */
export function ForecastTable({ rows, waves }: { rows: HourRow[]; /** Whether a source gave forecast waves. */ waves: boolean }) {
  return (
    <table className="w-full text-small tabular-nums text-ink-2">
      <caption className="sr-only">Forecast by hour</caption>
      <thead>
        <tr className="text-left text-ink-3">
          <th scope="col" className="py-2 pl-4 font-medium">Time</th>
          <th scope="col" className="py-2 font-medium">Wind</th>
          {waves ? <th scope="col" className="py-2 font-medium">Waves</th> : null}
          <th scope="col" className="py-2 font-medium">Cloud</th>
          <th scope="col" className="py-2 font-medium">Rain</th>
          <th scope="col" className="py-2 pr-4 text-right font-medium">Air</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((h) => (
          <tr key={h.valid_at} className="border-t border-border" data-hour={h.hour}>
            <th scope="row" className="py-2 pl-4 text-left font-normal">{h.hour}</th>
            <td className="py-2">
              {h.wind_mph === null ? "" : (
                <span className="inline-flex items-center gap-1">
                  <span data-field="wind">{h.wind_mph}</span> mph
                  {/* The arrow points the way the wind is going; the letters say where it comes from. */}
                  {h.wind_dir_deg === null ? null : <><ArrowUp size={12} aria-hidden style={{ transform: `rotate(${(h.wind_dir_deg + 180) % 360}deg)` }} /><span title={`Wind from ${windFrom(h.wind_dir_deg)}`}>{compassPoint(h.wind_dir_deg)}</span></>}
                </span>
              )}
            </td>
            {waves ? <td className="py-2">{h.wave_ft === null ? "" : <><span data-field="waves">{h.wave_ft}</span> ft</>}</td> : null}
            <td className="py-2">{h.cloud_pct === null ? "" : `${h.cloud_pct}%`}</td>
            <td className="py-2" data-field="rain">{h.rain_pct === null ? "" : `${h.rain_pct}%`}</td>
            <td className="py-2 pr-4 text-right">{h.air_f === null ? "" : `${h.air_f} °F`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
