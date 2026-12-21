/* ملفي — مسح الصور بالكاميرا: تعديل الميل + تبييض الورق + قص الحواف */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function grayOf(data, W, H) {
    const g = new Float32Array(W * H);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) {
      g[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }
    return g;
  }

  /* تقدير خلفية الصفحة بشبكة تصغير + متوسط متحرك */
  function backgroundOf(g, W, H, cell) {
    const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    const small = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        let sum = 0, n = 0;
        const y0 = y * cell, x0 = x * cell;
        for (let yy = y0; yy < Math.min(H, y0 + cell); yy += 2) {
          for (let xx = x0; xx < Math.min(W, x0 + cell); xx += 2) {
            sum += g[yy * W + xx];
            n++;
          }
        }
        small[y * gw + x] = n ? sum / n : 255;
      }
    }
    // تمرير متوسط 3x3 لتقليل الضوضاء
    const sm = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        let sum = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy, xx = x + dx;
            if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) { sum += small[yy * gw + xx]; n++; }
          }
        }
        sm[y * gw + x] = sum / n;
      }
    }
    const bg = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const gy = clamp(Math.floor(y / cell), 0, gh - 1) * gw;
      const row = y * W;
      for (let x = 0; x < W; x++) {
        bg[row + x] = sm[gy + clamp(Math.floor(x / cell), 0, gw - 1)];
      }
    }
    return bg;
  }

  /* كشف ميل الصفحة عبر تباين مسقط الصفوف */
  function detectSkew(g, W, H, maxDeg) {
    const step = Math.max(2, Math.round(W / 260));
    const pts = [];
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) {
        if (g[y * W + x] < 128) pts.push(x, y);
      }
    }
    if (pts.length < 200) return 0;
    const score = (deg) => {
      const r = (deg * Math.PI) / 180, s = Math.sin(r), c = Math.cos(r);
      const bins = new Float32Array(Math.ceil(H + W) + 2);
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i], y = pts[i + 1];
        const yy = Math.round(y * c - x * s) + W;
        if (yy >= 0 && yy < bins.length) bins[yy]++;
      }
      let m = 0;
      for (let i = 0; i < bins.length; i++) m += bins[i];
      m /= bins.length;
      let v = 0;
      for (let i = 0; i < bins.length; i++) { const d = bins[i] - m; v += d * d; }
      return v;
    };
    let best = 0, bestScore = -1;
    for (let d = -maxDeg; d <= maxDeg; d += 2) {
      const s = score(d);
      if (s > bestScore) { bestScore = s; best = d; }
    }
    for (let d = best - 1; d <= best + 1; d += 0.5) {
      const s = score(d);
      if (s > bestScore) { bestScore = s; best = d; }
    }
    return best;
  }

  function percentiles(arr) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < arr.length; i += 5) hist[clamp(Math.round(arr[i]), 0, 255)]++;
    let total = 0;
    for (let i = 0; i < 256; i++) total += hist[i];
    const at = (q) => {
      let acc = 0;
      for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= total * q) return i; }
      return 255;
    };
    return { lo: at(0.06), hi: at(0.9) };
  }

  SPDF.scanPhoto = async function (file, opts) {
    opts = opts || {};
    const maxDim = opts.maxDim || 1250;
    const { bmp, w, h } = await SPDF.loadBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const W = Math.max(40, Math.round(w * scale));
    const H = Math.max(40, Math.round(h * scale));

    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(bmp, 0, 0, W, H);
    if (bmp.close) { try { bmp.close(); } catch (e) {} }

    const img = ctx.getImageData(0, 0, W, H);
    const g = grayOf(img.data, W, H);

    // 1) تبييض الخلفية: نقدّر الخلفية بتصغير الصورة ثم تكبيرها (تنعيم طبيعي)
    const sw = Math.max(8, Math.round(W / 18)), sh = Math.max(8, Math.round(H / 18));
    const small = document.createElement('canvas');
    small.width = sw; small.height = sh;
    small.getContext('2d').drawImage(cv, 0, 0, sw, sh);
    const bcv = document.createElement('canvas');
    bcv.width = W; bcv.height = H;
    const bctx = bcv.getContext('2d');
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(small, 0, 0, W, H);
    const bd = bctx.getImageData(0, 0, W, H).data;
    const bg = new Float32Array(W * H);
    for (let i = 0, p4 = 0; i < bg.length; i++, p4 += 4) {
      bg[i] = 0.299 * bd[p4] + 0.587 * bd[p4 + 1] + 0.114 * bd[p4 + 2];
    }
    const norm = new Float32Array(W * H);
    for (let i = 0; i < norm.length; i++) {
      norm[i] = clamp((g[i] / Math.max(1, bg[i])) * 235, 0, 255);
    }

    // 2) الورق أبيض والحبر يفضل غامق (من غير ما نقلب الصورة)
    for (let i = 0; i < norm.length; i++) {
      const v = norm[i];
      norm[i] = v >= 200 ? 255 : clamp(v * 0.85, 0, 255);
    }

    // 3) كشف الميل
    const angle = detectSkew(norm, W, H, 8);

    // 4) نكتب الصورة النظيفة ونلفّها
    const out = ctx.createImageData(W, H);
    for (let i = 0, p = 0; i < norm.length; i++, p += 4) {
      const v = norm[i];
      out.data[p] = out.data[p + 1] = out.data[p + 2] = v;
      out.data[p + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);

    let rot = cv;
    if (Math.abs(angle) > 0.3) {
      const rad = (angle * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
      const RW = Math.round(W * cos + H * sin);
      const RH = Math.round(W * sin + H * cos);
      rot = document.createElement('canvas');
      rot.width = RW; rot.height = RH;
      const rc = rot.getContext('2d');
      rc.fillStyle = '#FFFFFF';
      rc.fillRect(0, 0, RW, RH);
      rc.translate(RW / 2, RH / 2);
      rc.rotate(-rad);
      rc.drawImage(cv, -W / 2, -H / 2);
    }

    // 5) قص الحواف الزايدة (نسبة الحبر في كل صف/عمود)
    const rw = rot.width, rh = rot.height;
    const rctx = rot.getContext('2d');
    const rimg = rctx.getImageData(0, 0, rw, rh).data;
    const inkRow = new Uint32Array(rh), inkCol = new Uint32Array(rw);
    for (let y = 0; y < rh; y += 2) {
      for (let x = 0; x < rw; x += 2) {
        if (rimg[(y * rw + x) * 4] < 200) { inkRow[y]++; inkCol[x]++; }
      }
    }
    const rowMin = Math.max(2, rh * 0.004), colMin = Math.max(2, rw * 0.004);
    let top = 0, bottom = rh - 1, left = 0, right = rw - 1;
    while (top < rh && inkRow[top] < rowMin) top++;
    while (bottom > top && inkRow[bottom] < rowMin) bottom--;
    while (left < rw && inkCol[left] < colMin) left++;
    while (right > left && inkCol[right] < colMin) right--;
    const pad = Math.round(Math.min(rw, rh) * 0.012);
    top = clamp(top - pad, 0, rh - 1); left = clamp(left - pad, 0, rw - 1);
    bottom = clamp(bottom + pad, top + 10, rh - 1); right = clamp(right + pad, left + 10, rw - 1);

    let cw = right - left + 1, ch = bottom - top + 1;
    if (cw < rw * 0.3 || ch < rh * 0.3) { left = 0; top = 0; cw = rw; ch = rh; }
    const final = document.createElement('canvas');
    final.width = cw; final.height = ch;
    const fc = final.getContext('2d');
    fc.fillStyle = '#FFFFFF';
    fc.fillRect(0, 0, cw, ch);
    fc.drawImage(rot, left, top, cw, ch, 0, 0, cw, ch);

    const blob = await new Promise((r) => final.toBlob(r, 'image/jpeg', 0.9));
    const base = (file.name || 'scan').replace(/\.[a-z0-9]+$/i, '');
    const outFile = new File([blob], base + '-scan.jpg', { type: 'image/jpeg' });
    outFile.__scanned = true;
    return { file: outFile, angle, width: cw, height: ch };
  };
})();
