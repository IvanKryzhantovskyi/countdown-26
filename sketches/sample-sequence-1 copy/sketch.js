/* ============================================================================
 * LIQUID "1" — густая белая жидкость, управляемая скроллом (Vanilla JS, Canvas 2D)
 *
 * АРХИТЕКТУРА
 * 1. Симуляция: ~300 невидимых частиц-«капель». У каждой три позиции:
 *      hang   — точка в висящей сверху массе с потёками,
 *      target — точка внутри органической цифры «1» (сэмплируется из Path2D),
 *      exit   — смещение вниз за экран.
 *    Положение — детерминированная функция сглаженного скролла (с задержкой
 *    у каждой частицы) → анимация полностью обратима при прокрутке вверх.
 * 2. Рендер: частицы рисуются одним path белыми кругами, а метаболл-эффект даёт
 *    CSS-фильтр на canvas: blur() + contrast() = порог по яркости. Круги
 *    сливаются в цельную массу с гладкими краями, без градиентов и точек.
 * 3. Разрез: по сегменту движения мыши частицы получают смещение/импульс в
 *    стороны от линии разреза. Пружина медленно (и с колебаниями) стягивает их
 *    обратно — масса вязко «срастается».
 * Использование: <script src="liquid-one.js"></script> (canvas создаётся сам).
 * ========================================================================== */
(() => {
	'use strict';

	const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
	const smooth = t => t * t * (3 - 2 * t);
	const rnd = Math.random;

	// ---- DOM: чёрная страница, фиксированный canvas, «распорка» для скролла ----
	document.documentElement.style.background = '#000';
	Object.assign(document.body.style, { margin: '0', background: '#000' });
	const cv = document.createElement('canvas');
	Object.assign(cv.style, { position: 'fixed', left: 0, top: 0, width: '100%', height: '100%', display: 'block' });
	const spacer = document.createElement('div');
	document.body.append(cv, spacer);
	const ctx = cv.getContext('2d');
	const scratch = document.createElement('canvas').getContext('2d'); // для isPointInPath

	// ---- Состояние ----
	let W, H, dpr, R, N;                 // размеры, радиус капли, число частиц
	let hx, hy, tx, ty, d1, d2, ph;      // hang / target / задержки / фаза
	let ox, oy, vx, vy, cx, cy;          // смещение от разреза, скорость, текущая позиция
	let S = 0;                           // сглаженный прогресс скролла 0..1
	let pmx = null, pmy = null;          // предыдущая позиция мыши
	const K = 0.006, DAMP = 0.92;        // пружина возврата и вязкость

	// ---- Построение сцены (при старте и ресайзе) ----
	function build() {
		W = innerWidth; H = innerHeight;
		dpr = Math.min(devicePixelRatio || 1, 1.5);           // ограничиваем нагрузку
		cv.width = W * dpr; cv.height = H * dpr;
		spacer.style.height = H * 5 + 'px';                    // диапазон скролла = 4 экрана

		const h = Math.min(H * 0.74, W * 1.1);                // высота цифры
		const sp = clamp(h / 30, 12, 26);                      // шаг сетки сэмплов
		R = sp * 0.95;                                         // радиус капли
		cv.style.filter = `blur(${R * 0.5}px) contrast(28)`;   // метаболлы: размытие + порог

		// Органичная «1»: толстый ствол + изогнутый флажок (координаты в долях h)
		const bx = W / 2 - 0.27 * h, by = (H - h) / 2;
		const p = new Path2D();
		const m = (x, y) => [bx + x * h, by + y * h];
		const mv = (x, y) => p.moveTo(...m(x, y));
		const cu = (a, b, c, d, e, f) => p.bezierCurveTo(...m(a, b), ...m(c, d), ...m(e, f));
		mv(.32, 0);
		cu(.40, -.02, .48, -.01, .52, .02);   // верх
		cu(.55, .30, .52, .70, .53, .98);     // правый край ствола
		cu(.53, 1.02, .27, 1.02, .27, .98);   // скруглённый низ
		cu(.26, .70, .28, .45, .27, .34);     // левый край вверх
		cu(.20, .33, .10, .34, .06, .37);     // низ флажка
		cu(.00, .40, -.01, .28, .04, .25);    // кончик флажка
		cu(.12, .22, .25, .12, .32, 0);       // верх флажка
		p.closePath();

		// Сэмплируем шестиугольную сетку внутри формы (+ полоса по контуру)
		scratch.lineWidth = R;
		const T = [];
		for (let row = 0, y = by - sp; y < by + h + sp; y += sp * 0.87, row++)
			for (let x = bx - sp + (row & 1) * sp / 2; x < bx + 0.6 * h; x += sp)
				if (scratch.isPointInPath(p, x, y) || scratch.isPointInStroke(p, x, y)) T.push(x, y);
		N = T.length / 2;

		// Висящая масса: колонки разной длины (синусы + несколько длинных потёков)
		const half = W * (W < H ? 0.45 : 0.34), dx = sp * 0.9;
		const x0 = W / 2 - half, nc = Math.ceil(2 * half / dx);
		const bumps = Array.from({ length: 4 }, () => [rnd() * nc, 1.2 + rnd() * 1.5, H * (0.15 + rnd() * 0.25)]);
		let L, scale = 0.6;
		do {                                                   // увеличиваем длину, пока не хватит частиц
			scale *= 1.12; L = [];
			for (let j = 0; j < nc; j++) {
				let len = sp * 1.8 + H * 0.12 * (0.5 + 0.5 * Math.sin(j * 0.45 + 1.3));
				for (const b of bumps) len += b[2] * Math.exp(-(((j - b[0]) / b[1]) ** 2));
				for (let y = -R * 1.5; y < len * scale; y += sp * 0.8) L.push(x0 + j * dx + (rnd() - .5) * 3, y);
			}
		} while (L.length / 2 < N);

		// Берём N верхних точек и сопоставляем с целями по x (с шумом) — потоки идут «рядом»
		const byX = (A, idx, jit) => {
			const k = idx.map(i => A[2 * i] + (rnd() - .5) * jit);
			return idx.map((_, i) => i).sort((a, b) => k[a] - k[b]).map(i => idx[i]);
		};
		const hi = byX(L, [...Array(L.length / 2).keys()].sort((a, b) => L[2 * a + 1] - L[2 * b + 1]).slice(0, N), sp * 5);
		const ti = byX(T, [...Array(N).keys()], sp * 5);

		const F = () => new Float32Array(N);
		[hx, hy, tx, ty, d1, d2, ph, ox, oy, vx, vy, cx, cy] = Array.from({ length: 13 }, F);
		let maxHy = 1;
		for (let i = 0; i < N; i++) {
			hx[i] = L[2 * hi[i]]; hy[i] = L[2 * hi[i] + 1];
			tx[i] = T[2 * ti[i]]; ty[i] = T[2 * ti[i] + 1];
			maxHy = Math.max(maxHy, hy[i]);
			ph[i] = rnd() * 6.283;
		}
		for (let i = 0; i < N; i++) {
			d1[i] = (1 - hy[i] / maxHy) * 0.6 + rnd() * 0.4;     // кончики потёков отрываются первыми
			d2[i] = clamp(1 - (ty[i] - by) / h) * 0.7 + rnd() * 0.3; // нижние частицы уходят первыми
		}
		pmx = pmy = null;
	}

	// Вес «цифра сформирована» — разрез работает только в этой фазе
	const formWeight = () => smooth(clamp((S - 0.3) / 0.15)) * (1 - smooth(clamp((S - 0.6) / 0.1)));

	// ---- Разрез: сегмент движения мыши раздвигает частицы по обе стороны ----
	function cut(ax, ay, bx, by) {
		const w = formWeight(); if (w < 0.05) return;
		const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy); if (len < 1) return;
		const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, reach = R * 2.2;
		const push = R * 1.6 * w * Math.min(1, len / 25 + 0.4), maxO = R * 3;
		for (let i = 0; i < N; i++) {
			const rx = cx[i] - ax, ry = cy[i] - ay;
			const d = rx * nx + ry * ny, t = rx * ux + ry * uy;
			if (Math.abs(d) > reach || t < -R || t > len + R) continue;
			const f = 1 - Math.abs(d) / reach, s = d >= 0 ? 1 : -1;
			ox[i] += nx * s * push * f; oy[i] += ny * s * push * f;
			vx[i] += nx * s * push * f * 0.15; vy[i] += ny * s * push * f * 0.15;
			const o = Math.hypot(ox[i], oy[i]);                  // ограничиваем смещение
			if (o > maxO) { ox[i] *= maxO / o; oy[i] *= maxO / o; }
		}
	}
	addEventListener('pointermove', e => {
		if (e.pointerType === 'touch') return;                 // на тач-устройствах скролл важнее
		if (pmx !== null) cut(pmx, pmy, e.clientX, e.clientY);
		pmx = e.clientX; pmy = e.clientY;
	});
	addEventListener('pointerleave', () => { pmx = pmy = null; });

	// ---- Главный цикл ----
	let prevS = 0;
	function frame(now) {
		requestAnimationFrame(frame);
		const max = document.documentElement.scrollHeight - H;
		S += ((max > 0 ? clamp(scrollY / max) : 0) - S) * 0.09;  // сглаживание = вязкость
		const P1 = clamp(S / 0.45);                              // 0..0.45 — формирование «1»
		const P2 = clamp((S - 0.62) / 0.38);                     // 0.62..1 — уход вниз
		prevS = S;

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
		ctx.fillStyle = '#fff'; ctx.beginPath();

		for (let i = 0; i < N; i++) {
			// пружина возврата после разреза (недодемпфирована → лёгкие колебания)
			vx[i] = (vx[i] - ox[i] * K) * DAMP; vy[i] = (vy[i] - oy[i] * K) * DAMP;
			ox[i] += vx[i]; oy[i] += vy[i];

			// стекание: y — плавно вниз, x — с опозданием (струя сначала падает, потом стягивается)
			const t = clamp((P1 - d1[i] * 0.45) / 0.55);
			const ex = smooth(clamp((t - 0.2) / 0.8));
			let x = hx[i] + (tx[i] - hx[i]) * ex;
			let y = hy[i] + (ty[i] - hy[i]) * smooth(t);
			x += Math.sin(now * 0.004 + ph[i]) * R * 0.45 * 4 * t * (1 - t); // извивание в пути
			y += Math.sin(now * 0.002 + ph[i]) * R * 0.06;                   // «дыхание» массы

			if (P2 > 0) {                                        // уход за экран с ускорением
				const u = clamp((P2 - d2[i] * 0.55) / 0.45);
				y += (H + 4 * R) * u * u;
				x += Math.sin(now * 0.004 + ph[i]) * R * 1.2 * u * (1 - u);
			}
			x += ox[i]; y += oy[i];
			cx[i] = x; cy[i] = y;
			ctx.moveTo(x + R, y); ctx.arc(x, y, R, 0, 6.2832);   // все круги — один path, одна заливка
		}
		ctx.fill();
	}

	// ---- Ресайз (с дебаунсом) и запуск ----
	let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 120); });
	build();
	requestAnimationFrame(frame);
})();