// NIVEX - pantallas de la app
// los datos se piden en api.js, aqui solo se muestran y se calculan cosas
(function () {
  "use strict";
  const API = window.NivexAPI;
  const C = window.NIVEX_CONFIG;
  const HOUR = 3600e3, DAY = 24 * HOUR;
  const $ = (s, el = document) => el.querySelector(s);

  // íconos
  const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICON = {
    inicio: svg('<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>'),
    historial: svg('<path d="M5 20V11M11 20V5M17 20v-7M2 20h20"/>'),
    sugerencias: svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>'),
    alertas: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21h4"/>'),
    ajustes: svg('<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#fff"/><circle cx="15" cy="17" r="2.5" fill="#fff"/>'),
    refresh: svg('<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/>'),
    nivel_bajo: svg('<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>'),
    fuga: svg('<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>'),
    desconectado: svg('<path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>'),
    lleno: svg('<path d="M5 12l5 5L20 7"/>'),
  };

  const ROUTES = [
    { id: "inicio", label: "Inicio", title: "Inicio" },
    { id: "historial", label: "Historial", title: "Historial" },
    { id: "sugerencias", label: "Sugerencias", title: "Sugerencias IA" },
    { id: "alertas", label: "Alertas", title: "Alertas" },
    { id: "ajustes", label: "Ajustes", title: "Ajustes" },
  ];
  const TIPOS = { tinaco: "Tinaco", garrafon: "Garrafón", cisterna: "Cisterna", bebedero: "Bebedero" };
  const CATEG = { ahorro: "Ahorro", mantenimiento: "Mantenimiento", habitos: "Hábitos" };
  const ESTADO = { normal: "Normal", bajo: "Bajo", critico: "Crítico" };
  const PERIODS = { dia: { label: "Día", ms: DAY }, semana: { label: "Semana", ms: 7 * DAY }, mes: { label: "Mes", ms: 30 * DAY } };

  // estado
  const store = {
    get(k, d) { try { return localStorage.getItem("nivex." + k) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("nivex." + k, v); } catch { /* sin almacenamiento */ } },
  };
  const state = {
    devices: [], alerts: [], prefs: null,
    deviceId: store.get("device", null),
    period: "dia", alertFilter: "todas", sugFilter: "todas",
    openAlert: null, editId: null, route: "inicio", renderToken: 0,
  };
  const device = (id = state.deviceId) => state.devices.find((d) => d.id === id);

  // formato
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n, dec = 0) => new Intl.NumberFormat(C.LOCALE, { minimumFractionDigits: 0, maximumFractionDigits: dec }).format(n);
  const liters = (l, dev) => `${num(l, dev && dev.capacidad_l < 100 ? 1 : 0)} L`;
  const time = (iso) => new Date(iso).toLocaleTimeString(C.LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false });
  const dateShort = (iso) => new Date(iso).toLocaleDateString(C.LOCALE, { day: "numeric", month: "short" });
  function ago(iso) {
    if (!iso) return "sin datos";
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return "justo ahora";
    if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.round(h / 24);
    return d === 1 ? "ayer" : `hace ${d} días`;
  }
  function estado(pct, dev) {
    if (pct <= C.CRITICAL_PCT) return "critico";
    if (pct <= dev.umbral_pct) return "bajo";
    return "normal";
  }

  // cálculos con las lecturas
  // el consumo es lo que baja el nivel entre lecturas (si sube es que se lleno)
  function consumption(rs) {
    let total = 0;
    for (let i = 1; i < rs.length; i++) {
      const drop = rs[i - 1].litros - rs[i].litros;
      if (drop > 0) total += drop;
    }
    return total;
  }
  const since = (rs, t) => rs.filter((r) => Date.parse(r.fecha) >= t);
  function dailyAverage(rs, days) {
    if (rs.length < 2) return 0;
    const span = (Date.parse(rs[rs.length - 1].fecha) - Date.parse(rs[0].fecha)) / DAY;
    return consumption(rs) / Math.max(span, 1);
  }
  function peakWindow(rs) {
    if (rs.length < 2) return "—";
    const byHour = new Array(24).fill(0);
    for (let i = 1; i < rs.length; i++) {
      const drop = rs[i - 1].litros - rs[i].litros;
      if (drop > 0) byHour[new Date(rs[i].fecha).getHours()] += drop;
    }
    let best = 0, bestH = 0;
    for (let h = 0; h < 24; h++) {
      const v = byHour[h] + byHour[(h + 1) % 24];
      if (v > best) { best = v; bestH = h; }
    }
    return best > 0 ? `${bestH}–${(bestH + 2) % 24} h` : "—";
  }
  function durationText(litros, perDay) {
    if (!perDay || perDay <= 0) return "—";
    const days = litros / perDay;
    if (days < 1) return `≈ ${Math.max(1, Math.round(days * 24))} h`;
    return `≈ ${num(days, days < 10 ? 1 : 0)} días`;
  }
  async function readings(id, ms) {
    const dev = device(id);
    const hasta = new Date().toISOString();
    const desde = new Date(Date.now() - ms).toISOString();
    const rs = await API.getReadings(id, desde, hasta);
    return rs.map((r) => API.normalizeReading(r, dev)).sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  }

  // gráfica (svg)
  function sample(rs, max = 60) {
    if (rs.length <= max) return rs;
    const step = Math.ceil(rs.length / max), out = [];
    for (let i = 0; i < rs.length; i += step) out.push(rs[i]);
    if (out[out.length - 1] !== rs[rs.length - 1]) out.push(rs[rs.length - 1]);
    return out;
  }
  function chart(rs, { threshold, period = "dia", mini = false, from, to }) {
    const W = view().clientWidth < 640 ? 340 : 600, H = mini ? (W < 600 ? 90 : 120) : (W < 600 ? 200 : 220), L = mini ? 0 : 38, R = mini ? 0 : 10, T = 10, B = mini ? 6 : 26;
    const pts = sample(rs, mini ? 48 : 60);
    const t0 = from ?? Date.parse(pts[0].fecha), t1 = to ?? Date.parse(pts[pts.length - 1].fecha);
    const x = (t) => L + ((t - t0) / Math.max(t1 - t0, 1)) * (W - L - R);
    const y = (v) => T + (1 - v / 100) * (H - T - B);
    const line = pts.map((r) => `${x(Date.parse(r.fecha)).toFixed(1)},${y(r.nivel_pct).toFixed(1)}`).join(" ");
    let g = "";
    if (!mini) {
      [0, 50, 100].forEach((v) => {
        g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#ECE7DF"/>`;
        g += `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6E685F">${v}%</text>`;
      });
      for (let i = 0; i <= 4; i++) {
        const t = t0 + ((t1 - t0) * i) / 4, d = new Date(t);
        const lab = period === "dia" ? `${d.getHours()} h` : period === "semana" ? d.toLocaleDateString(C.LOCALE, { weekday: "short" }) : dateShort(d);
        g += `<text x="${x(t)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === 4 ? "end" : "middle"}" font-size="11" fill="#6E685F">${esc(lab)}</text>`;
      }
    } else {
      g += `<line x1="0" x2="${W}" y1="${H - 1}" y2="${H - 1}" stroke="#DAD3C8"/>`;
    }
    if (threshold != null) g += `<line x1="${L}" x2="${W - R}" y1="${y(threshold)}" y2="${y(threshold)}" stroke="#A39C90" stroke-dasharray="5 5"/>`;
    g += `<polyline points="${line}" fill="none" stroke="#2E2B27" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
    if (!mini) {
      g += `<circle class="marker" r="5" fill="#fff" stroke="#2E2B27" stroke-width="2" style="display:none"/>`;
      pts.forEach((r, i) => {
        g += `<circle class="hit" data-i="${i}" cx="${x(Date.parse(r.fecha))}" cy="${y(r.nivel_pct)}" r="10"/>`;
      });
    }
    return { html: `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica de nivel en el tiempo">${g}</svg>`, pts };
  }
  function bindChart(root, pts, dev, period) {
    const svgEl = root.querySelector("svg.chart"), tip = root.querySelector(".chart-tip"), mk = svgEl.querySelector(".marker");
    svgEl.addEventListener("click", (e) => {
      const c = e.target.closest(".hit"); if (!c) return;
      const r = pts[+c.dataset.i];
      mk.setAttribute("cx", c.getAttribute("cx")); mk.setAttribute("cy", c.getAttribute("cy")); mk.style.display = "";
      const when = period === "dia" ? time(r.fecha) : `${dateShort(r.fecha)} · ${time(r.fecha)}`;
      tip.textContent = `${when} · ${num(r.nivel_pct, 0)} % · ${liters(r.litros, dev)}`;
    });
  }

  // utilidades de interfaz
  let toastTimer;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }
  function banner(msg) { const b = $("#banner"); b.hidden = !msg; b.textContent = msg || ""; }
  const view = () => $("#view");
  const unread = () => state.alerts.filter((a) => !a.leida).length;
  const title = (t) => `<h2 class="view-title">${esc(t)}</h2>`;
  const chips = (name, opts, current) =>
    `<div class="chips" role="group">${opts.map(([v, l]) => `<button type="button" class="chip" data-${name}="${v}" aria-pressed="${v === current}">${esc(l)}</button>`).join("")}</div>`;

  function renderChrome() {
    const n = unread();
    const navHtml = ROUTES.map((r) => {
      const b = r.id === "alertas" && n ? `<span class="badge" aria-label="${n} sin leer">${n}</span>` : "";
      const cur = r.id === state.route ? ' aria-current="page"' : "";
      return `<a href="#/${r.id}"${cur}>${ICON[r.id]}<span>${r.label}</span>${b}</a>`;
    }).join("");
    $("#sideNav").innerHTML = navHtml;
    $("#tabBar").innerHTML = navHtml;
    $("#pageTitle").textContent = ROUTES.find((r) => r.id === state.route).title;
    $("#bellBtn").innerHTML = ICON.alertas + (n ? '<span class="dot"></span>' : "");
    $("#bellBtn").setAttribute("aria-label", n ? `Alertas, ${n} sin leer` : "Alertas");
    $("#refreshBtn").innerHTML = ICON.refresh;
    const sel = $("#deviceSelect");
    sel.innerHTML = state.devices.map((d) => `<option value="${esc(d.id)}"${d.id === state.deviceId ? " selected" : ""}>${esc(d.nombre)}</option>`).join("");
    $("#modeLabel").textContent = C.USE_MOCK ? "Mostrando datos de ejemplo" : "Conectado a la base de datos";
  }

  // pantalla: inicio
  async function viewInicio(tok) {
    const dev = device();
    const [rs, sugs] = await Promise.all([readings(dev.id, 7 * DAY), state.prefs.sugerencias_ia ? API.getSuggestions(dev.id) : []]);
    if (tok !== state.renderToken) return;
    if (!rs.length) {
      view().innerHTML = `<div class="card empty">Aún no hay lecturas de <b>${esc(dev.nombre)}</b>.<br>Revisa que el ESP32 esté encendido y conectado al WiFi.</div>`;
      return;
    }
    const last = rs[rs.length - 1];
    const st = estado(last.nivel_pct, dev);
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const iHoy = rs.findIndex((r) => Date.parse(r.fecha) >= midnight.getTime());
    const hoy = iHoy < 0 ? 0 : consumption(rs.slice(Math.max(0, iHoy - 1)));
    const avg = dailyAverage(rs, 7);
    const last24 = since(rs, Date.now() - DAY);
    const online = dev.en_linea;
    const sug = sugs.slice().sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))[0];
    const mini = last24.length > 1 ? chart(last24, { mini: true, threshold: dev.umbral_pct }).html : `<p class="muted">Sin lecturas en las últimas 24 h.</p>`;

    view().innerHTML = `
      <div class="grid dash">
        <section class="card c-tank">
          <div class="tank-card">
            <div class="tank ${st}" aria-hidden="true">
              <div class="tank-threshold" style="bottom:${dev.umbral_pct}%"></div>
              <div class="tank-fill" style="height:${Math.max(0, Math.min(100, last.nivel_pct))}%"></div>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;min-width:0">
              <span class="label">Nivel actual</span>
              <span class="level">${num(last.nivel_pct, 0)} %</span>
              <span style="font-size:14px;color:var(--ink-2)">${liters(last.litros, dev)} de ${liters(dev.capacidad_l, dev)}</span>
              <span class="pill ${st}" style="align-self:flex-start">${ESTADO[st]}</span>
            </div>
          </div>
          <p class="status-line ${online ? "" : "off"}" style="margin-top:14px"><span class="led"></span>
            Última lectura: ${ago(last.fecha)} · ${online ? "Sensor en línea" : "Sensor sin conexión"}</p>
        </section>
        <section class="c-stats">
          <div class="card"><div class="label">Consumo hoy</div><div class="big">${liters(hoy, dev)}</div></div>
          <div class="card"><div class="label">Duración estimada</div><div class="big">${durationText(last.litros, avg)}</div></div>
          <div class="card"><div class="label">Promedio diario (7 días)</div><div class="big">${liters(avg, dev)}</div></div>
          <div class="card"><div class="label">Umbral de alerta</div><div class="big">${num(dev.umbral_pct)} %</div></div>
        </section>
        <a class="card c-chart" href="#/historial" style="text-decoration:none;display:block" aria-label="Últimas 24 horas, ver historial completo">
          <div class="card-head"><h3 class="card-title">Últimas 24 h</h3><span class="link">Ver historial →</span></div>
          ${mini}
        </a>
        <section class="card c-sug">
          <div class="card-head"><h3 class="card-title" style="display:flex;gap:8px;align-items:center"><span style="width:20px;height:20px;display:inline-flex">${ICON.sugerencias}</span>Sugerencia de la IA</h3></div>
          ${!state.prefs.sugerencias_ia ? `<p class="muted" style="margin:0 0 10px;font-size:13.5px">Las sugerencias están desactivadas. Puedes activarlas en Ajustes.</p><a class="link" href="#/ajustes">Ir a Ajustes →</a>`
            : sug ? `<p style="margin:0;font-weight:600">${esc(sug.titulo)}</p><p class="muted" style="margin:6px 0 10px;font-size:13.5px">${esc(sug.detalle)}</p><a class="link" href="#/sugerencias">Ver todas →</a>`
            : `<p class="muted" style="margin:0 0 10px;font-size:13.5px">Todavía no hay sugerencias para este dispositivo.</p><a class="link" href="#/sugerencias">Generar sugerencias →</a>`}
        </section>
      </div>`;
  }

  // pantalla: historial
  let lastHistory = null;
  async function viewHistorial(tok) {
    const dev = device(), p = PERIODS[state.period];
    const rs = await readings(dev.id, p.ms);
    if (tok !== state.renderToken) return;
    lastHistory = { dev, rs, period: state.period };
    const head = title(`Historial · ${dev.nombre}`) + chips("period", Object.entries(PERIODS).map(([k, v]) => [k, v.label]), state.period);
    if (rs.length < 2) {
      view().innerHTML = head + `<div class="card empty">No hay lecturas suficientes en este periodo.</div>`;
      return;
    }
    const days = p.ms / DAY;
    const total = consumption(rs);
    const span = Math.max((Date.parse(rs[rs.length - 1].fecha) - Date.parse(rs[0].fecha)) / DAY, 1 / 24);
    const avg = total / Math.max(span, Math.min(days, 1));
    const c = chart(rs, { threshold: dev.umbral_pct, period: state.period, from: Date.now() - p.ms, to: Date.now() });
    const recent = rs.slice(-20).reverse();
    const totalLabel = { dia: "Consumo 24 h", semana: "Consumo semana", mes: "Consumo mes" }[state.period];
    view().innerHTML = head + `
      <div class="grid two">
        <div class="stack">
          <section class="card" id="chartCard">
            ${c.html}
            <div class="chart-legend">- - Umbral de alerta (${num(dev.umbral_pct)} %)</div>
            <div class="chart-tip">Toca un punto para ver el valor exacto.</div>
          </section>
          <div class="stats3">
            <div class="card"><div class="label">Promedio/día</div><div class="big">${liters(avg, dev)}</div></div>
            <div class="card"><div class="label">Hora pico</div><div class="big">${peakWindow(rs)}</div></div>
            <div class="card"><div class="label">${totalLabel}</div><div class="big">${liters(total, dev)}</div></div>
          </div>
        </div>
        <div class="stack">
          <section class="card">
            <div class="card-head"><h3 class="card-title">Lecturas recientes</h3></div>
            <div class="table-wrap"><table>
              <thead><tr><th>${state.period === "dia" ? "Hora" : "Fecha"}</th><th>Nivel</th><th>Litros</th></tr></thead>
              <tbody>${recent.map((r) => `<tr><td>${state.period === "dia" ? time(r.fecha) : `${dateShort(r.fecha)} ${time(r.fecha)}`}</td><td>${num(r.nivel_pct, 0)} %</td><td>${liters(r.litros, dev)}</td></tr>`).join("")}</tbody>
            </table></div>
          </section>
          <button class="btn ghost block" type="button" id="csvBtn">Descargar reporte (CSV)</button>
        </div>
      </div>`;
    bindChart($("#chartCard"), c.pts, dev, state.period);
  }
  function downloadCSV() {
    if (!lastHistory) return;
    const { dev, rs, period } = lastHistory;
    const rows = [["fecha", "hora", "nivel_pct", "litros"]].concat(rs.map((r) => {
      const d = new Date(r.fecha);
      return [d.toLocaleDateString(C.LOCALE), time(r.fecha), r.nivel_pct.toFixed(1), r.litros.toFixed(1)];
    }));
    const csv = "﻿" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `nivex-${dev.id}-${period}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Reporte descargado");
  }

  // pantalla: sugerencias
  async function viewSugerencias(tok) {
    const dev = device();
    const [sugs, rs] = await Promise.all([API.getSuggestions(dev.id), readings(dev.id, 14 * DAY)]);
    if (tok !== state.renderToken) return;
    const now = Date.now();
    const thisW = consumption(rs.filter((r) => Date.parse(r.fecha) >= now - 7 * DAY));
    const prevW = consumption(rs.filter((r) => Date.parse(r.fecha) < now - 7 * DAY));
    const delta = prevW > 0 ? ((thisW - prevW) / prevW) * 100 : null;
    const list = sugs.filter((s) => state.sugFilter === "todas" || s.categoria === state.sugFilter)
      .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
    const off = !state.prefs.sugerencias_ia;

    view().innerHTML = title("Sugerencias IA") + `
      <div class="grid two" style="grid-template-columns:1fr 1.6fr">
        <div class="stack sug-list" style="order:2">
          ${chips("sug", [["todas", "Todas"], ["ahorro", "Ahorro"], ["mantenimiento", "Mantenimiento"], ["habitos", "Hábitos"]], state.sugFilter)}
          <div class="list">
            ${list.length ? list.map((s) => `
              <article class="card sug">
                <div class="sug-top"><h3>${esc(s.titulo)}</h3><span class="pill neutral">${CATEG[s.categoria] || esc(s.categoria)}</span></div>
                <p>${esc(s.detalle)}</p>
                ${s.ahorro_l_semana > 0 ? `<div class="save">Ahorro estimado: ${liters(s.ahorro_l_semana, dev)}/sem</div>` : ""}
                <div class="rate" role="group" aria-label="¿Te sirvió esta sugerencia?">
                  <button type="button" class="chip" data-rate="util" data-id="${esc(s.id)}" aria-pressed="${s.calificacion === "util"}">Útil</button>
                  <button type="button" class="chip" data-rate="no_util" data-id="${esc(s.id)}" aria-pressed="${s.calificacion === "no_util"}">No útil</button>
                </div>
              </article>`).join("") : `<div class="card empty">No hay sugerencias en esta categoría.</div>`}
          </div>
        </div>
        <div class="stack sug-side" style="order:1">
          <section class="card">
            <div class="label">Tu patrón esta semana</div>
            ${delta == null ? `<p class="muted" style="margin:8px 0 0">Se necesita al menos una semana de datos para comparar.</p>`
              : `<div style="display:flex;align-items:baseline;gap:10px;margin-top:6px"><span class="trend ${delta > 0 ? "up" : "down"}">${delta > 0 ? "+" : "−"}${num(Math.abs(delta), 0)} %</span>
                 <span class="muted" style="font-size:13.5px">de consumo vs. la semana pasada</span></div>
                 <p class="muted" style="margin:8px 0 0;font-size:13px">${liters(thisW, dev)} esta semana · ${liters(prevW, dev)} la anterior</p>`}
          </section>
          ${off ? `<p class="muted" style="margin:0;font-size:13.5px">Las sugerencias de la IA están desactivadas en Ajustes.</p>` : ""}
          <button class="btn block" type="button" id="genBtn"${off ? " disabled" : ""}>Generar nuevas sugerencias</button>
        </div>
      </div>`;
  }

  // pantalla: alertas
  async function viewAlertas(tok) {
    state.alerts = await API.getAlerts();
    if (tok !== state.renderToken) return;
    renderChrome();
    const n = unread();
    const list = state.alerts.filter((a) => state.alertFilter === "todas" || !a.leida)
      .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
    view().innerHTML = title("Alertas") + chips("afilter", [["todas", "Todas"], ["noleidas", `No leídas (${n})`]], state.alertFilter) + `
      <div class="list" style="max-width:760px">
        ${list.length ? list.map((a) => {
          const dev = device(a.device_id), open = state.openAlert === a.id;
          return `<article class="alert ${esc(a.tipo)}">
            <button type="button" class="alert-head" data-alert="${esc(a.id)}" aria-expanded="${open}">
              <span class="alert-ico">${ICON[a.tipo] || ICON.alertas}</span>
              <span style="min-width:0"><span class="alert-title">${esc(a.titulo)}</span><br>
              <span class="alert-meta">${esc(dev ? dev.nombre : a.device_id)} · ${ago(a.fecha)}</span></span>
              ${a.silenciada ? '<span class="tag">Silenciada</span>' : ""}
              ${!a.leida ? '<span class="unread" aria-label="Sin leer"></span>' : ""}
            </button>
            ${open ? `<div class="alert-body">${esc(a.mensaje)}
              <div class="actions">
                <button type="button" class="btn small" data-see="${esc(a.device_id)}">Ver nivel</button>
                <button type="button" class="btn small ghost" data-mute="${esc(a.id)}">${a.silenciada ? "Reactivar" : "Silenciar"}</button>
              </div></div>` : ""}
          </article>`;
        }).join("") : `<div class="card empty">${state.alertFilter === "noleidas" ? "No tienes alertas sin leer." : "No hay alertas."}</div>`}
        <button class="btn ghost block" type="button" id="readAllBtn" style="margin-top:6px"${n ? "" : " disabled"}>Marcar todas como leídas</button>
      </div>`;
  }

  // pantalla: ajustes
  async function viewAjustes(tok) {
    if (!state.editId || !device(state.editId)) state.editId = state.deviceId;
    const d = device(state.editId), pr = state.prefs;
    if (!d) {
      view().innerHTML = title("Ajustes") + `<div class="card empty">Todavía no tienes dispositivos.<br><br><button type="button" class="btn small" id="addBtn">+ Agregar dispositivo NIVEX</button></div>`;
      return;
    }
    view().innerHTML = title("Ajustes") + `
      <form id="settingsForm" novalidate>
      <div class="grid two" style="grid-template-columns:1fr 1.3fr">
        <div class="stack">
          <section class="card">
            <h3 class="section-label">Mis dispositivos</h3>
            <div class="dev-list">
              ${state.devices.map((x) => `<button type="button" class="dev" data-edit="${esc(x.id)}" aria-pressed="${x.id === d.id}">
                <span><span class="dev-name">${esc(x.nombre)}</span><br><span class="label">${TIPOS[x.tipo] || esc(x.tipo)} · ${liters(x.capacidad_l, x)}</span></span>
                <span class="pill ${x.en_linea ? "" : "critico"}">${x.en_linea ? "En línea" : "Sin conexión"}</span></button>`).join("")}
            </div>
            <button type="button" class="btn ghost block" id="addBtn" style="margin-top:12px">+ Agregar dispositivo NIVEX</button>
          </section>
          <section class="card">
            <h3 class="section-label">Notificaciones</h3>
            <label class="switch-row">Notificaciones push<input class="switch" type="checkbox" name="push"${pr.push ? " checked" : ""}></label>
            <label class="switch-row">Sugerencias de la IA<input class="switch" type="checkbox" name="sugerencias_ia"${pr.sugerencias_ia ? " checked" : ""}></label>
            <label class="switch-row">Resumen semanal por correo<input class="switch" type="checkbox" name="resumen_correo"${pr.resumen_correo ? " checked" : ""}></label>
          </section>
        </div>
        <div class="stack">
          <section class="card">
            <h3 class="section-label">Recipiente · ${esc(d.nombre)}</h3>
            <label class="field">Nombre<input name="nombre" required maxlength="40" value="${esc(d.nombre)}"></label>
            <div class="field">Tipo de recipiente
              <div class="seg" role="group">${Object.entries(TIPOS).map(([k, v]) => `<button type="button" class="chip" data-tipo="${k}" aria-pressed="${d.tipo === k}">${v}</button>`).join("")}</div>
            </div>
            <div class="row2">
              <label class="field">Altura (cm)<input name="altura_cm" type="number" inputmode="decimal" min="1" step="0.1" required value="${d.altura_cm}"></label>
              <label class="field">Capacidad (L)<input name="capacidad_l" type="number" inputmode="decimal" min="0.1" step="0.1" required value="${d.capacidad_l}"></label>
            </div>
            <p class="label" style="margin:-4px 0 0">La altura y la capacidad se usan para convertir la distancia del sensor HC-SR04 en % y litros.</p>
          </section>
          <section class="card">
            <h3 class="section-label">Umbral de alerta</h3>
            <div class="range-row">
              <input type="range" name="umbral_pct" min="5" max="60" step="1" value="${d.umbral_pct}" aria-label="Umbral de alerta en por ciento">
              <output class="range-val" id="umbralOut">${d.umbral_pct} %</output>
            </div>
            <p class="label" style="margin:8px 0 0">Recibirás una alerta cuando el nivel baje de este porcentaje.</p>
          </section>
          <p class="form-error" id="settingsError" hidden></p>
          <button class="btn block" type="submit">Guardar cambios</button>
        </div>
      </div>
      </form>`;
    $("#settingsForm").dataset.tipo = d.tipo;
  }

  // router
  const VIEWS = { inicio: viewInicio, historial: viewHistorial, sugerencias: viewSugerencias, alertas: viewAlertas, ajustes: viewAjustes };
  async function render({ silent = false } = {}) {
    const id = (location.hash.replace(/^#\/?/, "") || "inicio").split("?")[0];
    const changed = id !== state.route;
    state.route = VIEWS[id] ? id : "inicio";
    renderChrome();
    const tok = ++state.renderToken;
    if (!silent) view().innerHTML = `<div class="skeleton"></div>`;
    try {
      if (!state.devices.length && state.route !== "ajustes") {
        view().innerHTML = `<div class="card empty">No hay dispositivos registrados.<br><br><a class="btn small" href="#/ajustes">Agregar dispositivo</a></div>`;
        return;
      }
      await VIEWS[state.route](tok);
      banner("");
      if (changed) view().scrollTop = 0;
    } catch (err) {
      console.error(err);
      if (tok !== state.renderToken) return;
      banner("No se pudo conectar con el servidor. Revisa tu conexión o la dirección API_BASE_URL en js/config.js.");
      view().innerHTML = `<div class="card empty">No se pudieron cargar los datos.<br><br><button class="btn small" type="button" id="retryBtn">Reintentar</button></div>`;
    }
  }

  // eventos
  function bind() {
    window.addEventListener("hashchange", () => render());
    $("#deviceSelect").addEventListener("change", (e) => {
      state.deviceId = e.target.value; state.editId = e.target.value; store.set("device", state.deviceId); render();
    });
    $("#refreshBtn").addEventListener("click", async (e) => {
      const b = e.currentTarget; b.classList.add("spin");
      await reload(); await render({ silent: true });
      b.classList.remove("spin"); toast("Lectura actualizada");
    });

    view().addEventListener("click", async (e) => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.id === "retryBtn") { await init(); return; }
      if (t.dataset.period) { state.period = t.dataset.period; render({ silent: true }); return; }
      if (t.id === "csvBtn") { downloadCSV(); return; }
      if (t.dataset.sug) { state.sugFilter = t.dataset.sug; render({ silent: true }); return; }
      if (t.dataset.rate) {
        const was = t.getAttribute("aria-pressed") === "true";
        await API.rateSuggestion(t.dataset.id, was ? null : t.dataset.rate);
        if (!was) toast("Calificación guardada");
        render({ silent: true }); return;
      }
      if (t.id === "genBtn") {
        t.disabled = true; t.textContent = "Generando…";
        try { await API.generateSuggestions(state.deviceId); state.sugFilter = "todas"; toast("Nuevas sugerencias listas"); }
        catch { toast("No se pudieron generar sugerencias"); }
        render({ silent: true }); return;
      }
      if (t.dataset.afilter) { state.alertFilter = t.dataset.afilter; render({ silent: true }); return; }
      if (t.dataset.alert) {
        const a = state.alerts.find((x) => x.id === t.dataset.alert);
        state.openAlert = state.openAlert === a.id ? null : a.id;
        if (!a.leida) await API.updateAlert(a.id, { leida: true });
        render({ silent: true }); return;
      }
      if (t.dataset.see) {
        if (device(t.dataset.see)) { state.deviceId = t.dataset.see; store.set("device", state.deviceId); }
        location.hash = "#/inicio"; return;
      }
      if (t.dataset.mute) {
        const a = state.alerts.find((x) => x.id === t.dataset.mute);
        await API.updateAlert(a.id, { silenciada: !a.silenciada });
        toast(a.silenciada ? "Alerta reactivada" : "Alerta silenciada");
        render({ silent: true }); return;
      }
      if (t.id === "readAllBtn") { await API.markAllAlertsRead(); state.openAlert = null; toast("Todas marcadas como leídas"); render({ silent: true }); return; }
      if (t.dataset.edit) { state.editId = t.dataset.edit; render({ silent: true }); return; }
      if (t.dataset.tipo) {
        const f = $("#settingsForm"); f.dataset.tipo = t.dataset.tipo;
        f.querySelectorAll("[data-tipo]").forEach((b) => b.setAttribute("aria-pressed", b === t));
        return;
      }
      if (t.id === "addBtn") { openAdd(); return; }
    });

    view().addEventListener("input", (e) => {
      if (e.target.name === "umbral_pct") $("#umbralOut").textContent = `${e.target.value} %`;
    });

    view().addEventListener("submit", async (e) => {
      if (e.target.id !== "settingsForm") return;
      e.preventDefault();
      const f = e.target, err = $("#settingsError");
      const nombre = f.nombre.value.trim(), altura = parseFloat(f.altura_cm.value), cap = parseFloat(f.capacidad_l.value);
      const msg = !nombre ? "Escribe un nombre para el recipiente."
        : !(altura > 0) ? "La altura debe ser mayor a 0 cm."
        : !(cap > 0) ? "La capacidad debe ser mayor a 0 L." : "";
      err.hidden = !msg; err.textContent = msg;
      if (msg) return;
      const btn = f.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = "Guardando…";
      try {
        await Promise.all([
          API.updateDevice(state.editId, { nombre, tipo: f.dataset.tipo, altura_cm: altura, capacidad_l: cap, umbral_pct: +f.umbral_pct.value }),
          API.updatePreferences({ push: f.push.checked, sugerencias_ia: f.sugerencias_ia.checked, resumen_correo: f.resumen_correo.checked }),
        ]);
        await reload();
        state.deviceId = state.editId; store.set("device", state.deviceId);
        toast("Cambios guardados");
        location.hash = "#/inicio";
      } catch (ex) {
        console.error(ex);
        err.hidden = false; err.textContent = "No se pudieron guardar los cambios. Intenta de nuevo.";
        btn.disabled = false; btn.textContent = "Guardar cambios";
      }
    });

    // agregar dispositivo
    const dlg = $("#addDialog"), form = $("#addForm");
    $("#addCancel").addEventListener("click", () => dlg.close());
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("#addError");
      const data = {
        nombre: form.nombre.value.trim(), id: form.device_id.value.trim().toLowerCase(),
        altura_cm: parseFloat(form.altura_cm.value), capacidad_l: parseFloat(form.capacidad_l.value), tipo: form.tipo.value,
      };
      const msg = !data.nombre ? "Escribe un nombre."
        : !/^[a-z0-9-]+$/.test(data.id) ? "El ID solo puede tener minúsculas, números y guiones."
        : device(data.id) ? "Ya existe un dispositivo con ese ID."
        : !(data.altura_cm > 0) || !(data.capacidad_l > 0) ? "Escribe la altura y la capacidad (mayores a 0)." : "";
      err.hidden = !msg; err.textContent = msg;
      if (msg) return;
      try {
        await API.addDevice(data); await reload();
        state.editId = data.id; dlg.close(); toast("Dispositivo agregado"); render({ silent: true });
      } catch { err.hidden = false; err.textContent = "No se pudo agregar el dispositivo."; }
    });

    // boton para ver como celular en la compu
    const exit = document.createElement("button");
    exit.className = "btn preview-exit"; exit.type = "button"; exit.textContent = "Salir de vista celular";
    document.body.appendChild(exit);
    const toggle = () => { document.body.classList.toggle("preview"); fitPreview(); };
    $("#previewBtn").addEventListener("click", toggle);
    exit.addEventListener("click", toggle);
    window.addEventListener("resize", fitPreview);

    setInterval(() => {
      if (document.hidden || !["inicio", "historial"].includes(state.route)) return;
      if (document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
      reload().then(() => render({ silent: true })).catch(() => {});
    }, C.REFRESH_MS);
  }
  function fitPreview() {
    const s = $("#shell");
    if (!document.body.classList.contains("preview")) { s.style.transform = ""; return; }
    s.style.transform = `scale(${Math.min(1, (innerHeight - 40) / 864)})`;
  }
  function openAdd() {
    const f = $("#addForm"); f.reset(); $("#addError").hidden = true;
    $("#addDialog").showModal();
  }

  async function reload() {
    const [devices, alerts, prefs] = await Promise.all([API.getDevices(), API.getAlerts(), API.getPreferences()]);
    state.devices = devices; state.alerts = alerts; state.prefs = prefs;
    if (!device()) state.deviceId = devices[0] && devices[0].id;
  }
  async function init() {
    try {
      await reload();
      await render();
    } catch (err) {
      console.error(err);
      banner("No se pudo conectar con el servidor. Revisa tu conexión o la dirección API_BASE_URL en js/config.js.");
      view().innerHTML = `<div class="card empty">No se pudieron cargar los datos.<br><br><button class="btn small" type="button" id="retryBtn">Reintentar</button></div>`;
    }
  }

  bind();
  init();
})();
