// Slow drifting starfield. Three depth layers, a faint twinkle, and a gentle
// parallax with the pointer. Respects reduced motion.
export function startSky(): void {
  const c = document.getElementById("sky") as HTMLCanvasElement | null;
  if (!c) return;
  const ctx = c.getContext("2d")!;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0, dpr = 1, mx = 0, my = 0;
  type Star = { x: number; y: number; z: number; r: number; p: number; hue: number };
  let stars: Star[] = [];
  const seed = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = c.width = innerWidth * dpr; h = c.height = innerHeight * dpr;
    c.style.width = innerWidth + "px"; c.style.height = innerHeight + "px";
    const n = Math.floor((innerWidth * innerHeight) / 5200);
    stars = Array.from({ length: n }, () => {
      const z = Math.random();
      return { x: Math.random() * w, y: Math.random() * h, z, r: (0.35 + z * 1.15) * dpr, p: Math.random() * 6.28,
        hue: Math.random() < 0.18 ? 215 : Math.random() < 0.1 ? 330 : 0 };
    });
  };
  const draw = (t: number) => {
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      const tw = reduce ? 0.8 : 0.55 + 0.45 * Math.sin(t / 1400 + s.p);
      const x = (s.x + mx * s.z * 18 * dpr + (reduce ? 0 : t * 0.002 * s.z * dpr)) % w;
      const y = s.y + my * s.z * 12 * dpr;
      ctx.beginPath();
      ctx.arc(x < 0 ? x + w : x, y, s.r, 0, 6.283);
      ctx.fillStyle = s.hue ? `hsla(${s.hue},80%,82%,${0.25 + 0.55 * tw * s.z})` : `rgba(235,240,255,${0.15 + 0.7 * tw * s.z})`;
      ctx.fill();
    }
    if (!reduce) requestAnimationFrame(draw);
  };
  addEventListener("resize", seed);
  addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  seed();
  requestAnimationFrame(draw);
}
