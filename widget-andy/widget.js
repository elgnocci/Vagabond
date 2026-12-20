// Andy · Mi lista de hoy. Una tarea programada lee la app Andy y escribe data.json; aquí solo se muestra.
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, HOUR = 3600000, DAY = 24 * HOUR;
const MIN = 3, MAX = 5;
// Colores de Andy: morado de la app, crema del mosaico de Andy.
const K = {
  ground: P("#5B4BA6", "#2E2550"), ink: P("#FFFFFF", "#F4EFFA"), soft: P("#E9E2FF", "#CFC4F5"),
  accent: P("#F4E5C8", "#F4E5C8"), onAccent: P("#3B2A1A", "#3B2A1A"),
  band: P("#8576C9", "#55498F"), extra: P("#7062B6", "#433A75"), line: P("#7A6BBF", "#4A4083"),
};
// SYSTEM.
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const text = v => (typeof v === "string" ? v.trim() : "");
// DATES.
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
// AGE. La tarea corre una vez al día: vieja después de 2 días y 1 hora.
const WAIT = DAY, OLD = 2 * WAIT + HOUR;
const sayAge = age => (age < OLD ? "" : "hace " + Math.floor(age / DAY) + " días");

const WEEK = ["lu", "ma", "mi", "ju", "vi", "sá", "do"];

widget = {
  initialState: { at: 0, day: "", mode: "", rows: [], done: 0, total: 0, streak: 0, week: [] }, refreshMinutes: 60,
  async load(ctx) {
    const d = storage.get("data", null), at = d && typeof d.at === "string" ? Date.parse(d.at) : NaN;
    const num = (v, most) => (typeof v === "number" && v >= 0 ? Math.min(Math.floor(v), most) : 0);
    ctx.state.at = isNaN(at) ? 0 : at;
    ctx.state.day = d ? text(d.day) : "";
    ctx.state.mode = d && ["lista", "principal", "vacio"].includes(d.mode) ? d.mode : "";
    ctx.state.rows = (d && Array.isArray(d.rows) ? d.rows : []).filter(r => r && text(r.title)).slice(0, MAX).map(r => ({ title: text(r.title), note: text(r.note), done: r.done === true }));
    ctx.state.done = num(d?.done, MAX);
    ctx.state.total = num(d?.total, MAX);
    ctx.state.streak = num(d?.streak, 3650);
    ctx.state.week = (d && Array.isArray(d.week) ? d.week : []).slice(-7).map(w => (w === true ? 1 : w === false ? 0 : -1));
  },
  timeline(ctx) { return ctx.state.at ? [...midnights(ctx.now, 2), { at: ctx.state.at + OLD, state: {} }].filter(e => e.at > ctx.now).sort((a, b) => a.at - b.at) : []; },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.size, s = ctx.state, E = edge(ctx), fs = ctx.fontScale, small = f === "small", large = f === "large";
    const wide = f === "wide" || large, inW = W - 2 * E, lh = z => Math.ceil(z * 1.34) * fs;
    const today = dayOf(ctx.now, ctx.timeZone), fresh = s.at > 0 && dayOf(s.day, ctx.timeZone) === today;
    const age = s.at ? sayAge(ctx.now - s.at) : "", list = s.mode === "lista", met = list && s.done >= MIN;
    // Cuánto ocupa un texto: líneas al cortar por palabras (0.6 por letra, 0.7 mayúsculas).
    const lines = (v, z, room) => { let n = 1, w = 0; for (const word of String(v).split(" ")) { const ww = [...word].reduce((a, c) => a + (c >= "A" && c <= "Z" ? 0.7 : 0.6), 0) * z * fs; if (ww > room) return 99; if (w && w + 0.3 * z + ww > room) { n++; w = ww; } else w += (w ? 0.3 * z : 0) + ww; } return n; };
    // Cabecera.
    const label = list ? (fresh ? "Mi lista" : "Lista de ayer") : "Andy";
    const heroText = !s.at ? "Pronto" : list ? s.done + " de " + MIN : s.mode === "vacio" ? "Día libre" : "Sin lista";
    const subOf = [!s.at ? "Andy la prepara" : list ? (met ? "Mínimo cumplido" : "de " + s.total + " en la lista") : s.mode === "vacio" ? "Nada urgente" : "Lo principal", s.streak > 0 ? "racha " + s.streak : "", age];
    const sub = small ? (age || (s.streak > 0 ? "Racha " + s.streak : subOf[0])) : subOf.filter(Boolean).join(" · ");
    const heroRoom = wide ? inW * 0.45 : inW, hz = lines(heroText, 34, heroRoom) === 1 ? 34 : 28, hl = Math.min(2, lines(heroText, hz, heroRoom));
    const bar = h => Row(M.fillMaxWidth().height(h).semantics({ contentDescription: list ? s.done + " de " + MIN + " del mínimo, " + s.total + " en la lista" : "Lista sin armar" }), { horizontalArrangement: Arrangement.spacedBy(4) },
      Array.from({ length: MAX }, (_, i) => {
        const on = list && i < s.done, next = list ? i === s.done && i < Math.max(s.total, 1) : i === 0;
        const base = M.weight(1).fillMaxHeight().clip(RoundedCornerShape(h / 2)).background(on ? K.accent : i < MIN ? K.band : K.extra);
        return Box(next ? base.border(2, K.accent, RoundedCornerShape(h / 2)) : base);
      }));
    const subLines = Math.min(2, lines(sub, 13, wide ? inW * 0.5 : inW));
    let head, headH;
    if (wide) {
      head = Column(M.fillMaxWidth(),
        Row(M.fillMaxWidth(), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(12) },
          say(heroText, hz, Bold, K.ink),
          Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, say(label, 15, SemiBold, K.soft), say(sub, 13, Normal, K.soft, M, { maxLines: 2 }))),
        Spacer(M.height(8)), bar(16));
      headH = Math.max(lh(hz), lh(15) + 4 + lh(13) * subLines) + 8 + 16;
    } else {
      const barH = small && H < 190 ? 28 : 20, showLabel = !small || H >= 190, showSub = sub && (!small || age || H < 190);
      head = Column(M.fillMaxWidth(), { verticalArrangement: Arrangement.spacedBy(4) },
        showLabel ? say(label, 15, SemiBold, K.soft) : null, say(heroText, hz, Bold, K.ink, M, { maxLines: 2 }), showSub ? say(sub, 13, Normal, K.soft, M, { maxLines: 2 }) : null,
        Spacer(M.height(4)), bar(barH));
      headH = (showLabel ? lh(15) + 4 : 0) + lh(hz) * hl + (showSub ? 4 + lh(13) * subLines : 0) + 8 + barH;
    }
    // Capa de large: la semana, un punto por día; crema = mínimo cumplido.
    const week = Row(M.fillMaxWidth(), { horizontalArrangement: Arrangement.SpaceBetween },
      WEEK.map((d, i) => {
        const v = s.week.length === 7 ? s.week[i] : -1;
        return Column({ horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.spacedBy(4) },
          Box((v === 1 ? M.size(20).background(K.accent, CircleShape) : v === 0 ? M.size(20).background(K.band, CircleShape) : M.size(20).border(2, K.band, CircleShape)).semantics({ contentDescription: d + (v === 1 ? ": cumplido" : v === 0 ? ": no cumplido" : ": sin lista") })),
          say(d, 13, Normal, K.soft));
      }));
    const weekH = large ? 16 + 20 + 4 + lh(13) : 0;
    // Filas: solo donde caben enteras.
    const z = 13, rowW = small ? inW : inW - 24 - 10, notes = rowW >= 150 && (f === "tall" || large);
    const tl = Math.max(1, ...s.rows.map(r => lines(r.title, z, rowW)));
    const pitch = Math.max(28 * fs, tl * lh(z) + (notes ? 4 + lh(z) : 0) + 10);
    const room = H - 2 * E - headH - weekH - 12;
    const fitK = Math.floor(room / pitch), plain = small && fitK < 1, k = Math.max(1, Math.min(s.rows.length || 1, fitK));
    const line = (i, r) => Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(4) },
      r.done ? Icon("check", M.size(14), { tint: K.accent, bold: true, contentDescription: "Hecha" }) : null,
      say((r.done ? "" : (i + 1) + ". ") + r.title, z, SemiBold, r.done ? K.soft : K.ink, M.weight(1), { maxLines: tl, ...(r.done ? { textDecoration: TextDecoration.LineThrough } : {}) }));
    const row = (i, r) => small ? line(i, r) : Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(10) },
      Box((r.done ? M.size(24).background(K.accent, CircleShape) : M.size(24).border(2, K.line, CircleShape)).semantics({ contentDescription: r.done ? "Hecha" : "Pendiente" }), { contentAlignment: Alignment.Center },
        r.done ? Icon("check", M.size(14), { tint: K.onAccent, bold: true }) : say(String(i + 1), 13, SemiBold, K.ink)),
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) },
        say(r.title, z, SemiBold, K.ink, M, { maxLines: tl, ...(r.done ? { textDecoration: TextDecoration.LineThrough } : {}) }),
        notes && r.note ? say(r.note, z, Normal, K.soft) : null));
    const rows = plain ? Spacer(M.weight(1)) : s.rows.length
      ? LazyColumn(M.weight(1).fillMaxWidth(), itemsIndexed(s.rows, { key: (i) => "r" + i }, row))
      : Box(M.weight(1).fillMaxWidth(), { contentAlignment: Alignment.CenterStart }, say(!s.at ? "Aquí verá su lista" : "Nada esperando", 15, Normal, K.soft, M, { maxLines: 2 }));
    if (f === "wide" && H < 160) {
      return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize().padding({ horizontal: E, vertical: 12 }), { verticalArrangement: Arrangement.Center },
        Row(M.fillMaxWidth(), { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(12) },
          say(heroText, hz, Bold, K.ink), say(label, 15, SemiBold, K.soft, M.weight(1))),
        Spacer(M.height(8)), bar(16)));
    }
    return Surface({ color: K.ground, contentColor: K.ink }, Column(M.fillMaxSize().padding(E),
      head, large ? [Spacer(M.height(16)), week] : null, Spacer(M.height(12)), rows));
  },
};
