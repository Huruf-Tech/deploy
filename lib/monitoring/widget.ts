import type { TProjectUptime } from "@/lib/monitoring/projectUptime.ts";
import type { TStatusWidget } from "@/schemas/monitoring/statusWidget.ts";

/**
 * A status widget's page (PLAN §39.5): plain HTML and inline CSS, no
 * scripts, refreshed every 60 s. Shows only what its maker picked.
 */

const esc = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

const percent = (value: number | null) =>
  value === null ? "—" : `${value >= 99.995 ? 100 : value.toFixed(2)}%`;

const bytes = (n: number) =>
  n >= 2 ** 30
    ? `${+(n / 2 ** 30).toFixed(1)} GB`
    : n >= 2 ** 20
    ? `${Math.round(n / 2 ** 20)} MB`
    : `${Math.round(n / 1024)} KB`;

const duration = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48
    ? `${hours} h ${minutes % 60} min`
    : `${Math.round(hours / 24)} days`;
};

const when = (date: Date | string) =>
  new Date(date).toISOString().slice(0, 16).replace("T", " ") + " UTC";

const CAUSE = {
  replicas: "Not answering its health check",
  offline: "Its servers were offline",
  public: "Its address didn't answer",
};

/** A day's bar: green, amber below 99.9%, red below 99%, grey before it existed. */
const tone = (uptime: number | null) =>
  uptime === null
    ? "none"
    : uptime >= 99.9
    ? "ok"
    : uptime >= 99
    ? "warn"
    : "bad";

/** A 24-hour line as an inline SVG. */
function spark(values: number[]) {
  if (values.length < 2) return "";
  const max = Math.max(...values) || 1;
  const points = values.map((v, i) =>
    `${((i / (values.length - 1)) * 100).toFixed(1)},${
      (22 - (v / max) * 20).toFixed(1)
    }`
  ).join(" ");
  return `<svg class="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}"/></svg>`;
}

/** How tall the iframe should be for what it shows. */
export function widgetHeight(shows: TStatusWidget["shows"]) {
  // Measured: padding, header and footer 88; the rows' divider 17 once.
  const rows: Record<TStatusWidget["shows"][number], number> = {
    status: 0,
    uptime: 54,
    bars: 56,
    responseTime: 30,
    cpu: 30,
    memory: 30,
    storage: 30,
    lastDeploy: 30,
    incidents: 120,
  };
  const divider = shows.some((s) => rows[s] === 30) ? 17 : 0;
  return 88 + divider + shows.reduce((sum, s) => sum + rows[s], 0);
}

export function renderWidget(
  widget: Pick<TStatusWidget, "title" | "shows" | "theme" | "style">,
  data: TProjectUptime,
) {
  const has = (s: TStatusWidget["shows"][number]) => widget.shows.includes(s);
  const title = esc(widget.title || data.name);
  const state = data.status === "down"
    ? { label: "Down", cls: "bad" }
    : data.status === "stopped"
    ? { label: "Stopped", cls: "none" }
    : { label: "Operational", cls: "ok" };
  const parts: string[] = [];

  if (has("uptime")) {
    parts.push(`<div class="grid">${
      ([
        ["24 h", data.uptime.day],
        ["7 days", data.uptime.week],
        ["30 days", data.uptime.month],
        ["90 days", data.uptime.quarter],
      ] as const).map(([label, value]) =>
        `<div><span class="muted">${label}</span><strong>${
          percent(value)
        }</strong></div>`
      ).join("")
    }</div>`);
  }
  if (has("bars")) {
    // One SVG, not 90 flex boxes: boxes snap to whole pixels and come out
    // 2 or 3 px wide; scaled rects keep the same width.
    parts.push(
      `<svg class="bars" viewBox="0 0 ${
        data.days.length * 5 - 2
      } 28" preserveAspectRatio="none" role="img" aria-label="Uptime over the last 90 days">${
        data.days.map((d, i) =>
          `<rect class="${tone(d.uptime)}" x="${
            i * 5
          }" width="3" height="28"><title>${d.day}: ${
            percent(d.uptime)
          }</title></rect>`
        ).join("")
      }</svg><div class="row muted small"><span>90 days ago</span><span>Today</span></div>`,
    );
  }
  const rows: string[] = [];
  if (has("responseTime") && data.responseMs !== undefined) {
    rows.push(
      `<div class="row"><span class="muted">Response time</span><span>${
        Math.round(data.responseMs)
      } ms</span></div>`,
    );
  }
  const usage = data.usage;
  /** "used / total", amber from 80% and red from 90% of the total. */
  const of = (
    used: number,
    total: number,
    show: (n: number) => string,
    unit = "",
  ) => {
    const share = total ? used / total : 0;
    const cls = share >= 0.9 ? "hot bad" : share >= 0.8 ? "hot warn" : "";
    return `<span class="${cls}">${show(used)}${
      total ? ` <span class="muted">/ ${show(total)}</span>` : ""
    }${unit}</span>`;
  };
  if (has("cpu") && usage) {
    rows.push(
      `<div class="row"><span class="muted">CPU</span>${
        spark(data.usage24h.map((u) => u.cpu))
      }${
        of(usage.cpu, data.limits.cpu, (n) => `${+n.toFixed(2)}`, " vCPU")
      }</div>`,
    );
  }
  if (has("memory") && usage) {
    rows.push(
      `<div class="row"><span class="muted">Memory</span>${
        spark(data.usage24h.map((u) => u.mem))
      }${of(usage.mem, data.limits.mem, bytes)}</div>`,
    );
  }
  if (has("storage") && usage) {
    rows.push(
      `<div class="row"><span class="muted">Storage</span>${
        of(usage.disk, data.limits.disk, bytes)
      }</div>`,
    );
  }
  if (has("lastDeploy") && data.lastDeploy) {
    rows.push(
      `<div class="row"><span class="muted">Last deploy</span><span>${
        esc(data.lastDeploy.status)
      } · ${when(data.lastDeploy.at)}</span></div>`,
    );
  }
  if (rows.length) parts.push(`<div class="rows">${rows.join("")}</div>`);
  if (has("incidents")) {
    parts.push(
      `<div class="incidents"><span class="muted small">Recent incidents</span>${
        data.incidents.length
          ? data.incidents.slice(0, 3).map((i) =>
            `<div class="row small"><span>${
              CAUSE[i.cause]
            }</span><span class="muted">${when(i.from)} · ${
              i.to ? duration(i.ms) : "ongoing"
            }</span></div>`
          ).join("")
          : `<div class="small muted">None in the last 90 days</div>`
      }</div>`,
    );
  }

  const scheme = widget.theme === "auto" ? "light dark" : widget.theme;
  // Validated colors and font (no quotes, braces or angle brackets).
  const st = widget.style ?? {};
  const custom = [
    st.bg && `--bg:${st.bg}`,
    st.fg && `--fg:${st.fg}`,
    st.muted && `--muted:${st.muted}`,
    st.border && `--line:${st.border};--none:${st.border}`,
    st.ok && `--ok:${st.ok}`,
    st.warn && `--warn:${st.warn}`,
    st.bad && `--bad:${st.bad}`,
    st.font && `--font:${st.font}`,
    st.radius !== undefined && `--radius:${st.radius}px`,
    st.padding !== undefined && `--pad:${st.padding}px`,
  ].filter(Boolean).join(";");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<meta name="robots" content="noindex">
<title>${title} status</title>
<style>
:root{color-scheme:${scheme};--bg:light-dark(#fff,#111113);--fg:light-dark(#18181b,#f4f4f5);--muted:light-dark(#71717a,#a1a1aa);--line:light-dark(#e4e4e7,#27272a);--ok:#16a34a;--warn:#d97706;--bad:#dc2626;--none:light-dark(#e4e4e7,#3f3f46);--font:system-ui,-apple-system,"Segoe UI",sans-serif;--radius:2px;--pad:14px;${custom}}
html{background:var(--bg);height:100%;scrollbar-width:none}
::-webkit-scrollbar{display:none}
*{box-sizing:border-box;margin:0}
body{font:13px/1.45 var(--font);background:var(--bg);color:var(--fg);padding:var(--pad) calc(var(--pad) + 2px);min-height:100%;display:flex;flex-direction:column}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
h1{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pill{display:inline-flex;align-items:center;gap:6px;font-weight:500;white-space:nowrap}
.pill::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--dot)}
.ok{--dot:var(--ok)}.warn{--dot:var(--warn)}.bad{--dot:var(--bad)}.none{--dot:var(--none)}
.muted{color:var(--muted)}.small{font-size:12px}.hot{color:var(--dot);font-weight:600}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
.grid div{display:flex;flex-direction:column}.grid strong{font-size:15px;font-variant-numeric:tabular-nums}
.bars{display:block;width:100%;height:28px}
.bars rect{fill:var(--dot);rx:var(--radius)}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:5px 0;font-variant-numeric:tabular-nums}
.row>span{white-space:nowrap}.row>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
.rows,.incidents{margin-top:10px;border-top:1px solid var(--line);padding-top:6px}
.rows .row+.row{border-top:1px solid var(--line)}
.spark{flex:1;height:18px;max-width:140px}.spark polyline{fill:none;stroke:var(--muted);stroke-width:1.5;vector-effect:non-scaling-stroke}
footer{margin-top:auto;padding-top:10px;font-size:11px}
.incidents{margin-top:auto}.incidents+footer{margin-top:0}body>:has(+.incidents){margin-bottom:10px}
</style>
</head>
<body>
<header><h1>${title}</h1>${
    has("status") ? `<span class="pill ${state.cls}">${state.label}</span>` : ""
  }</header>
${parts.join("\n")}
<footer class="muted">Monitored by Huruf Deploy</footer>
</body>
</html>`;
}

/**
 * The widget's data as JSON, for a site that draws its own UI: the same
 * picks as the page, so a key is there only when the widget shows it (its
 * value is null when there's no data yet). Uptimes are percentages, null
 * before the project existed; sizes are bytes; times ISO.
 */
export function widgetJson(
  widget: Pick<TStatusWidget, "title" | "shows">,
  data: TProjectUptime,
  now = new Date(),
) {
  const has = (s: TStatusWidget["shows"][number]) => widget.shows.includes(s);
  const { usage, limits } = data;
  const series = (key: "cpu" | "mem") =>
    data.usage24h.map((u) => ({ hour: u.hour, value: u[key] }));
  return {
    name: widget.title || data.name,
    ...(has("status") ? { status: data.status } : {}),
    ...(has("uptime") ? { uptime: data.uptime } : {}),
    ...(has("bars") ? { days: data.days } : {}),
    ...(has("responseTime") ? { responseMs: data.responseMs ?? null } : {}),
    ...(has("cpu")
      ? {
        cpu: usage
          ? { used: usage.cpu, total: limits.cpu, last24h: series("cpu") }
          : null,
      }
      : {}),
    ...(has("memory")
      ? {
        memory: usage
          ? { used: usage.mem, total: limits.mem, last24h: series("mem") }
          : null,
      }
      : {}),
    ...(has("storage")
      ? { storage: usage ? { used: usage.disk, total: limits.disk } : null }
      : {}),
    ...(has("lastDeploy") ? { lastDeploy: data.lastDeploy ?? null } : {}),
    // Never `detail`: it can carry internal errors.
    ...(has("incidents")
      ? {
        incidents: data.incidents.map((i) => ({
          cause: i.cause,
          label: CAUSE[i.cause],
          from: i.from,
          to: i.to ?? null,
          durationMs: i.ms,
        })),
      }
      : {}),
    updatedAt: now,
  };
}

/** What the iframe snippet looks like. */
export function embedSnippet(url: string, title: string, height: number) {
  return `<iframe src="${esc(url)}" title="${
    esc(title)
  } status" width="100%" height="${height}" style="border:0;max-width:640px" loading="lazy"></iframe>`;
}
