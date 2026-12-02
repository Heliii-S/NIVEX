// datos de prueba para cuando todavia no esta la api (USE_MOCK = true)
// tienen el mismo formato que la api
(function () {
  const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const now = Date.now();
  const iso = (t) => new Date(t).toISOString();

  // random con semilla para que siempre salgan los mismos datos
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // cuanto se gasta en cada hora (mas en la mañana y en la noche)
  const PROFILE = [1,1,1,1,1,2,4,12,12,5,4,4,5,7,7,3,3,3,4,8,8,7,2,1];
  const PSUM = PROFILE.reduce((a, b) => a + b, 0);

  const devices = [
    { id: "tinaco-casa", nombre: "Tinaco casa", tipo: "tinaco", altura_cm: 120, capacidad_l: 1000,
      umbral_pct: 20, en_linea: true, ultima_conexion: iso(now - 2 * MIN) },
    { id: "garrafon-oficina", nombre: "Garrafón oficina", tipo: "garrafon", altura_cm: 45, capacidad_l: 20,
      umbral_pct: 20, en_linea: true, ultima_conexion: iso(now - 4 * MIN) },
    { id: "bebedero-ganado", nombre: "Bebedero (ganado)", tipo: "bebedero", altura_cm: 60, capacidad_l: 200,
      umbral_pct: 25, en_linea: false, ultima_conexion: iso(now - 3 * HOUR) },
  ];

  // genera lecturas cada 30 min hacia atras desde el nivel actual
  function genReadings(dev, opts) {
    const r = rng(opts.seed);
    const step = 30 * MIN, n = (31 * DAY) / step;
    const cap = dev.capacidad_l;
    let level = (opts.currentPct / 100) * cap;
    const out = [];
    const end = opts.end;
    for (let i = 0; i < n; i++) {
      const t = end - i * step;
      const pct = (level / cap) * 100;
      out.push({
        fecha: iso(t),
        nivel_pct: Math.round(pct * 10) / 10,
        litros: Math.round(level * 10) / 10,
        distancia_cm: Math.round((dev.altura_cm * (1 - pct / 100)) * 10) / 10,
      });
      const h = new Date(t - step / 2).getHours();
      const cons = opts.daily * (PROFILE[h] / PSUM) * (step / HOUR) * (0.6 + 0.8 * r());
      let prev = level + cons;
      if (prev > cap * 0.98) prev = cap * (0.25 + 0.12 * r()); // aqui se lleno
      level = prev;
    }
    return out.reverse();
  }

  const readings = {
    "tinaco-casa": genReadings(devices[0], { seed: 11, currentPct: 62, daily: 165, end: now - 2 * MIN }),
    "garrafon-oficina": genReadings(devices[1], { seed: 23, currentPct: 18, daily: 5, end: now - 4 * MIN }),
    "bebedero-ganado": genReadings(devices[2], { seed: 37, currentPct: 48, daily: 70, end: now - 3 * HOUR }),
  };

  const alerts = [
    { id: "a1", device_id: "garrafon-oficina", tipo: "nivel_bajo", titulo: "Nivel bajo: 18 %",
      mensaje: "El nivel bajó del umbral de 20 %. Quedan aprox. 3.6 L.", fecha: iso(now - 25 * MIN), leida: false, silenciada: false },
    { id: "a2", device_id: "tinaco-casa", tipo: "fuga", titulo: "Consumo inusual: posible fuga",
      mensaje: "Entre la 1:00 y las 4:00 h el nivel bajó aunque normalmente no hay consumo a esa hora. Revisa llaves y tuberías.", fecha: iso(now - 1 * HOUR), leida: false, silenciada: false },
    { id: "a3", device_id: "bebedero-ganado", tipo: "desconectado", titulo: "Sensor desconectado",
      mensaje: "El ESP32 no envía lecturas desde hace 3 h. Revisa la alimentación y la señal WiFi.", fecha: iso(now - 3 * HOUR), leida: false, silenciada: false },
    { id: "a4", device_id: "tinaco-casa", tipo: "lleno", titulo: "Recipiente lleno",
      mensaje: "El tinaco llegó al 98 % de su capacidad.", fecha: iso(now - 26 * HOUR), leida: true, silenciada: false },
  ];

  const suggestions = [
    { id: "s1", device_id: "tinaco-casa", categoria: "mantenimiento", titulo: "Revisa posibles fugas",
      detalle: "Hay consumo de madrugada cuando nadie usa agua. Cierra todas las llaves por 1 h y revisa si el nivel sigue bajando.",
      ahorro_l_semana: 40, fecha: iso(now - 2 * HOUR), calificacion: null },
    { id: "s2", device_id: "tinaco-casa", categoria: "habitos", titulo: "Reparte el consumo pico",
      detalle: "El mayor consumo es entre 7 y 9 h. Mover la lavadora a la tarde evita que el tinaco baje tanto en la mañana.",
      ahorro_l_semana: 25, fecha: iso(now - 26 * HOUR), calificacion: null },
    { id: "s3", device_id: "tinaco-casa", categoria: "ahorro", titulo: "Programa el llenado",
      detalle: "Llenar el tinaco de noche, cuando hay mejor presión, reduce el tiempo de la bomba y los llenados incompletos.",
      ahorro_l_semana: 15, fecha: iso(now - 50 * HOUR), calificacion: "util" },
    { id: "s4", device_id: "garrafon-oficina", categoria: "habitos", titulo: "Cambia el garrafón antes del lunes",
      detalle: "El garrafón suele quedar abajo del 20 % los viernes. Pedir el cambio el viernes evita quedarse sin agua al inicio de semana.",
      ahorro_l_semana: 0, fecha: iso(now - 5 * HOUR), calificacion: null },
    { id: "s5", device_id: "bebedero-ganado", categoria: "mantenimiento", titulo: "Revisa el flotador del bebedero",
      detalle: "El nivel sube y baja en ciclos cortos. Un flotador desajustado puede tirar agua.",
      ahorro_l_semana: 30, fecha: iso(now - 30 * HOUR), calificacion: null },
  ];

  // para el boton de generar sugerencias
  const pool = [
    { categoria: "mantenimiento", titulo: "Limpia el sensor",
      detalle: "Polvo o humedad sobre el HC-SR04 pueden dar lecturas falsas. Límpialo cada mes.", ahorro_l_semana: 0 },
    { categoria: "ahorro", titulo: "Reutiliza el agua de la lavadora",
      detalle: "El agua del último enjuague sirve para el patio o el baño.", ahorro_l_semana: 60 },
    { categoria: "habitos", titulo: "Regaderazos de 5 minutos",
      detalle: "Bajar 3 minutos por regaderazo ahorra alrededor de 30 L por persona al día.", ahorro_l_semana: 90 },
  ];

  const preferences = { push: true, sugerencias_ia: true, resumen_correo: false };

  window.NIVEX_MOCK = { devices, readings, alerts, suggestions, pool, preferences };
})();
