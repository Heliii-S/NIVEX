// NIVEX - conexion con la base de datos
// todas las peticiones estan aqui, app.js nada mas llama estas funciones
(function () {
  const C = window.NIVEX_CONFIG;

  // fetch general
  async function http(method, path, body) {
    const headers = { "Content-Type": "application/json" };
    if (C.API_TOKEN) headers.Authorization = "Bearer " + C.API_TOKEN;
    const res = await fetch(C.API_BASE_URL + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`Error ${res.status} en ${method} ${path}`);
    return res.status === 204 ? null : res.json();
  }


function normalizeReading(r, device) {
  const out = { ...r };

  // Calcular el porcentaje usando la distancia del sensor
  if (device && out.distancia_cm != null && device.altura_cm > 0) {
    out.nivel_pct =
      ((device.altura_cm - Number(out.distancia_cm)) / device.altura_cm) * 100;
  }

  // Mantener el porcentaje entre 0 y 100
  out.nivel_pct = Math.max(0, Math.min(100, Number(out.nivel_pct)));

  // Conservar los litros reales recibidos de MariaDB
  out.litros = Number(out.litros);

  return out;
}


  // datos de prueba
  const M = window.NIVEX_MOCK;
  const wait = (v) => new Promise((ok) => setTimeout(() => ok(JSON.parse(JSON.stringify(v))), 120));
  let genCount = 0;

  const mock = {
    getDevices: () => wait(M.devices),
    getReadings: (id, desde, hasta) =>
      wait((M.readings[id] || []).filter((r) => {
        const t = Date.parse(r.fecha);
        return t >= Date.parse(desde) && t <= Date.parse(hasta);
      })),
    getLatestReading: (id) => wait((M.readings[id] || []).slice(-1)[0] || null),
    updateDevice: (id, data) => {
      const d = M.devices.find((x) => x.id === id);
      Object.assign(d, data);
      return wait(d);
    },
    addDevice: (data) => {
      const d = { en_linea: false, ultima_conexion: null, umbral_pct: 20, ...data };
      M.devices.push(d); M.readings[d.id] = [];
      return wait(d);
    },
    getAlerts: () => wait(M.alerts),
    updateAlert: (id, data) => {
      const a = M.alerts.find((x) => x.id === id);
      Object.assign(a, data);
      return wait(a);
    },
    markAllAlertsRead: () => { M.alerts.forEach((a) => (a.leida = true)); return wait(null); },
    getSuggestions: (deviceId) => wait(M.suggestions.filter((s) => s.device_id === deviceId)),
    rateSuggestion: (id, calificacion) => {
      const s = M.suggestions.find((x) => x.id === id);
      s.calificacion = calificacion;
      return wait(s);
    },
    generateSuggestions: (deviceId) => {
      const base = M.pool[genCount++ % M.pool.length];
      const s = { id: "g" + Date.now(), device_id: deviceId, fecha: new Date().toISOString(), calificacion: null, ...base };
      M.suggestions.unshift(s);
      return new Promise((ok) => setTimeout(() => ok([s]), 700));
    },
    getPreferences: () => wait(M.preferences),
    updatePreferences: (data) => { Object.assign(M.preferences, data); return wait(M.preferences); },
  };

  // api real
  const q = (o) => "?" + new URLSearchParams(o).toString();
  const real = {
    getDevices: () => http("GET", "/devices"),
    getReadings: (id, desde, hasta) => http("GET", `/devices/${encodeURIComponent(id)}/readings` + q({ desde, hasta })),
    getLatestReading: (id) => http("GET", `/devices/${encodeURIComponent(id)}/readings/latest`),
    updateDevice: (id, data) => http("PUT", `/devices/${encodeURIComponent(id)}`, data),
    addDevice: (data) => http("POST", "/devices", data),
    getAlerts: () => http("GET", "/alerts"),
    updateAlert: (id, data) => http("PATCH", `/alerts/${encodeURIComponent(id)}`, data),
    markAllAlertsRead: () => http("POST", "/alerts/mark-all-read"),
    getSuggestions: (deviceId) => http("GET", "/suggestions" + q({ device_id: deviceId })),
    rateSuggestion: (id, calificacion) => http("PATCH", `/suggestions/${encodeURIComponent(id)}`, { calificacion }),
    generateSuggestions: (deviceId) => http("POST", "/suggestions/generate", { device_id: deviceId }),
    getPreferences: () => http("GET", "/preferences"),
    updatePreferences: (data) => http("PUT", "/preferences", data),
  };

  window.NivexAPI = { ...(C.USE_MOCK ? mock : real), normalizeReading };
})();
