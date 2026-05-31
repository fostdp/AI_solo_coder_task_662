(function() {
  var canvas = document.getElementById('simCanvas');
  var ctx = canvas.getContext('2d');
  var W = 960;
  var H = 520;

  var CFG = {
    YA: 0.24, YH: 0.67, YF: 0.5, fP: 0.08, iXB: 0.086, iXP: 0.06,
    muH: 3.0, KS: 20.0, KOH: 0.2, bH: 0.62,
    muA: 0.8, KNH: 1.0, KOA_nit: 1.2, bA: 0.04,
    muF: 1.2, KS_F: 5.0, KOH_F: 0.05, bF: 0.3,
    ka: 0.08, kh: 1.5, KX: 0.03,
    thetaGrowth: 1.072, thetaDecay: 1.029, thetaHydro: 1.041, thetaAmm: 1.08,
    T_OPT_H: 30, T_OPT_A: 28, T_OPT_F: 25
  };

  function tempGrowthFactor(T, type) {
    var T_opt = type === 'A' ? CFG.T_OPT_A : (type === 'F' ? CFG.T_OPT_F : CFG.T_OPT_H);
    var f = Math.pow(CFG.thetaGrowth, T - 20);
    if (T > T_opt) f *= Math.exp(-0.11 * Math.pow(T - T_opt, 2));
    return f;
  }
  function tempDecayFactor(T) { return Math.pow(CFG.thetaDecay, T - 20); }
  function tempHydroFactor(T) { return Math.pow(CFG.thetaHydro, T - 20); }
  function tempAmmFactor(T) { return Math.pow(CFG.thetaAmm, T - 20); }

  function monod(S, K) { return S / (K + S); }
  function doSwitch(So, K) { return So / (K + So); }
  function filDOAdv(So) { return 1 / (1 + Math.exp((So - 0.3) * 10)); }
  function filFMAdv(F_M) { return 1 / (1 + Math.exp((F_M - 30) * -0.1)); }

  var simParams = {
    return_ratio: 0.5, aeration_rate: 2.0,
    influent_cod: 300, influent_nh4n: 35,
    hrt: 6, srt: 10, temperature: 20
  };

  function BiomassPool(name, total, dist) {
    dist = dist || [0.3, 0.5, 0.2];
    this.young = total * dist[0];
    this.mature = total * dist[1];
    this.old = total * dist[2];
  }
  BiomassPool.prototype.total = function() {
    return this.young + this.mature + this.old;
  };
  BiomassPool.prototype.activityFactor = function() {
    var t = this.total();
    return t < 0.01 ? 0 : (this.young * 1.15 + this.mature * 1.0 + this.old * 0.55) / t;
  };
  BiomassPool.prototype.decayFactor = function() {
    var t = this.total();
    return t < 0.01 ? 1 : (this.young * 0.5 + this.mature * 1.0 + this.old * 1.6) / t;
  };
  BiomassPool.prototype.transition = function(srt, dt) {
    if (srt <= 0) return;
    var rate = 3 / srt;
    var y2m = this.young * rate * dt;
    var m2o = this.mature * rate * dt;
    this.young -= y2m;
    this.mature += y2m - m2o;
    this.old += m2o;
    if (this.young < 0) this.young = 0;
    if (this.mature < 0) this.mature = 0;
  };

  var xbh = new BiomassPool('Xbh', 1500, [0.3, 0.5, 0.2]);
  var xba = new BiomassPool('Xba', 150, [0.25, 0.5, 0.25]);
  var xf = new BiomassPool('Xf', 100, [0.4, 0.4, 0.2]);

  var simState = {
    xs: 300, xi: 45, ss_sub: 5, si: 30, so: 2.0, sno: 5, snh: 2, snd: 1, xnd: 5,
    cod_removal: 0, nh4n_removal: 0, cod_effluent: 0, nh4n_effluent: 0,
    mlss: 1950, svi: 120, eff_tss: 5, rGrowthH: 0, rGrowthA: 0
  };

  var displayState = {
    cod_removal: 0, nh4n_removal: 0,
    cod_effluent: 0, nh4n_effluent: 0,
    xbh: 1500, xba: 150, xf: 100, xs: 300,
    so: 2.0, sno: 5, snh: 2, mlss: 1950, svi: 120, eff_tss: 5,
    xbh_young: 450, xbh_mature: 750, xbh_old: 300,
    actH: 1.0, actA: 1.0, decH: 1.0
  };

  var bubbles = [], microbes = [], substrateParticles = [];
  var flowParticles = [], sludgeLayers = [];
  var time = 0, simAccum = 0, SIM_DT = 0.25;

  var AERATION = { x: 50, y: 80, w: 400, h: 260 };
  var CLARIFIER = { x: 560, y: 100, w: 220, h: 240, cx: 670, cy: 220, rx: 110, ry: 120 };

  function computeSVI(xfT, xbhT, DO_sw) {
    var filR = xfT / (xbhT + 0.001);
    return Math.max(60, Math.min(450, 80 + filR * 250 + (1 - DO_sw) * 80));
  }
  function effluentTSS(mlss_gL, overflowRate, svi) {
    var v0 = 7.0 * (150 / Math.max(svi, 60));
    var r = 0.5 * (svi / 150);
    var vs = v0 * Math.exp(-r * mlss_gL);
    var rem = Math.min(0.9999, vs / (vs + overflowRate + 0.001));
    var tss = 5 + mlss_gL * 1000 * (1 - rem) * 0.003;
    if (svi > 200) tss += (svi - 200) * 0.25;
    if (svi > 300) tss += (svi - 300) * 0.5;
    return Math.max(2, Math.min(150, tss));
  }

  function runTransientStep(dt) {
    var p = simParams;
    var T = p.temperature;
    var muH_eff = CFG.muH * tempGrowthFactor(T, 'H');
    var muA_eff = CFG.muA * tempGrowthFactor(T, 'A');
    var muF_eff = CFG.muF * tempGrowthFactor(T, 'F');
    var bH_eff = CFG.bH * tempDecayFactor(T);
    var bA_eff = CFG.bA * tempDecayFactor(T);
    var bF_eff = CFG.bF * tempDecayFactor(T);
    var kh_eff = CFG.kh * tempHydroFactor(T);
    var ka_eff = CFG.ka * tempAmmFactor(T);

    var Q = 100, V = Q * p.hrt / 24;
    var QR = p.return_ratio * Q, QW = Q / p.srt;
    var So_sat = 2.0 + p.aeration_rate * 2.5;
    var Ss_in = p.influent_cod * 0.35 - 30;

    var xbhT = xbh.total(), xbaT = xba.total(), xfT = xf.total();
    var actH = xbh.activityFactor(), actA = xba.activityFactor();
    var decH = xbh.decayFactor(), decA = xba.decayFactor(), decF = xf.decayFactor();

    var XR = Math.max(QR + QW, 1);
    var cF = (Q + QR) / XR;
    var XR_xbh = xbhT * cF, XR_xba = xbaT * cF;
    var XR_xs = simState.xs * cF, XR_xf = xfT * cF;
    var XR_xi = simState.xi * cF;

    var mH = monad(simState.ss_sub, CFG.KS) * doSwitch(simState.so, CFG.KOH);
    var DO_sw = doSwitch(simState.so, CFG.KOA_nit);
    var mA = monad(simState.snh, CFG.KNH) * DO_sw;
    var fDO = filDOAdv(simState.so);
    var FM = simState.ss_sub / (xbhT + 0.001);
    var fFM = filFMAdv(FM);
    var filAdv = fDO * 0.7 + fFM * 0.3;
    var mF = monad(simState.ss_sub, CFG.KS_F) * doSwitch(simState.so, CFG.KOH_F);

    var rGH = muH_eff * mH * xbhT * actH;
    var rGA = muA_eff * mA * xbaT * actA;
    var rGF = muF_eff * mF * xfT * (0.8 + filAdv * 0.6);
    var rDH = bH_eff * xbhT * decH;
    var rDA = bA_eff * xbaT * decA;
    var rDF = bF_eff * xfT * decF;
    var rHyd = kh_eff * (simState.xs / (CFG.KX * (xbhT + xfT) + simState.xs)) * mH * xbhT;
    var rAmm = ka_eff * simState.snd;

    var dtDay = dt / 24;
    var dSs = (Q * Ss_in + QR * simState.ss_sub - (Q + QR) * simState.ss_sub) / V
              - rGH / CFG.YH - rGF / CFG.YF + rHyd;
    var dXs = (Q * p.influent_cod * 0.5 + QR * XR_xs - (Q + QR) * simState.xs) / V
              + (1 - CFG.fP) * rDH + (1 - CFG.fP) * rDA + (1 - CFG.fP) * rDF - rHyd;
    var dXi = (QR * XR_xi - (Q + QR) * simState.xi) / V
              + CFG.fP * (rDH + rDA + rDF);
    var dXbh = (QR * XR_xbh - (Q + QR) * xbhT) / V + rGH - rDH;
    var dXba = (QR * XR_xba - (Q + QR) * xbaT) / V + rGA - rDA;
    var dXf = (QR * XR_xf - (Q + QR) * xfT) / V + rGF - rDF;
    var OUR = (1 - CFG.YH) / CFG.YH * rGH + (4.57 - CFG.YA) / CFG.YA * rGA
              + (1 - CFG.YF) / CFG.YF * rGF;
    var kla = p.aeration_rate * 8;
    var dSo = kla * 24 * (So_sat - simState.so) - OUR;
    var dSnh = (Q * p.influent_nh4n + QR * simState.snh - (Q + QR) * simState.snh) / V
               - CFG.iXB * rGH - (1 / CFG.YA + CFG.iXB) * rGA
               + CFG.iXB * rDH + CFG.iXB * rDF + rAmm;
    var dSno = (QR * simState.sno - (Q + QR) * simState.sno) / V + rGA / CFG.YA;
    var dSnd = (Q * p.influent_cod * 0.01 + QR * simState.snd - (Q + QR) * simState.snd) / V - rAmm;

    simState.ss_sub = Math.max(0.01, simState.ss_sub + dSs * dtDay);
    simState.xs = Math.max(0.01, simState.xs + dXs * dtDay);
    simState.xi = Math.max(0.01, simState.xi + dXi * dtDay);
    simState.so = Math.max(0.01, Math.min(So_sat, simState.so + dSo * dtDay));
    simState.snh = Math.max(0.01, simState.snh + dSnh * dtDay);
    simState.sno = Math.max(0.01, simState.sno + dSno * dtDay);
    simState.snd = Math.max(0.01, simState.snd + dSnd * dtDay);

    xbh.young += rGH * dtDay;
    var xbhMfrac = xbhT > 0 ? xbh.mature / xbhT : 0.5;
    var xbhOfrac = xbhT > 0 ? xbh.old / xbhT : 0.2;
    xbh.mature += (dXbh - rGH + rDH * 0.3) * dtDay * xbhMfrac;
    xbh.old += (-rDH * 1.3) * dtDay * xbhOfrac;
    xbh.transition(p.srt, dtDay);
    xbh.young = Math.max(1, xbh.young);
    xbh.mature = Math.max(1, xbh.mature);
    xbh.old = Math.max(1, xbh.old);

    xba.young += rGA * dtDay;
    var xbaMfrac = xbaT > 0 ? xba.mature / xbaT : 0.5;
    var xbaOfrac = xbaT > 0 ? xba.old / xbaT : 0.25;
    xba.mature += (dXba - rGA + rDA * 0.3) * dtDay * xbaMfrac;
    xba.old += (-rDA * 1.3) * dtDay * xbaOfrac;
    xba.transition(p.srt, dtDay);
    xba.young = Math.max(0.5, xba.young);
    xba.mature = Math.max(0.5, xba.mature);
    xba.old = Math.max(0.5, xba.old);

    xf.young += rGF * dtDay;
    var xfMfrac = xfT > 0 ? xf.mature / xfT : 0.4;
    var xfOfrac = xfT > 0 ? xf.old / xfT : 0.2;
    xf.mature += (dXf - rGF + rDF * 0.3) * dtDay * xfMfrac;
    xf.old += (-rDF * 1.3) * dtDay * xfOfrac;
    xf.transition(p.srt, dtDay);
    xf.young = Math.max(0.5, xf.young);
    xf.mature = Math.max(0.5, xf.mature);
    xf.old = Math.max(0.5, xf.old);

    var newxbhT = xbh.total(), newxfT = xf.total();
    simState.mlss = newxbhT + xba.total() + simState.xs + newxfT + simState.xi;
    simState.svi = computeSVI(newxfT, newxbhT, DO_sw);
    simState.eff_tss = effluentTSS(simState.mlss * 0.7 / 1000, Q / 50, simState.svi);

    simState.cod_effluent = simState.si + simState.ss_sub + simState.xi * 0.01 + simState.eff_tss * 1.2;
    simState.cod_removal = Math.max(0, Math.min(99.9, ((p.influent_cod - simState.cod_effluent) / p.influent_cod) * 100));
    simState.nh4n_effluent = simState.snh;
    simState.nh4n_removal = Math.max(0, Math.min(99.9, ((p.influent_nh4n - simState.snh) / p.influent_nh4n) * 100));

    simState.rGrowthH = rGH;
    simState.rGrowthA = rGA;
    simState.actH = actH;
    simState.actA = actA;
    simState.do_switch = DO_sw;
    simState.f_ratio = newxfT / (newxbhT + 0.001);
  }

  function lerpDisplay(dt) {
    var rate = 1 - Math.pow(0.05, dt / 60);
    var xbhT = xbh.total(), xbaT = xba.total(), xfT = xf.total();
    var target = {
      cod_removal: simState.cod_removal, nh4n_removal: simState.nh4n_removal,
      cod_effluent: simState.cod_effluent, nh4n_effluent: simState.nh4n_effluent,
      xbh: xbhT, xba: xbaT, xf: xfT, xs: simState.xs,
      so: simState.so, sno: simState.sno, snh: simState.snh,
      mlss: simState.mlss, svi: simState.svi, eff_tss: simState.eff_tss,
      xbh_young: xbh.young, xbh_mature: xbh.mature, xbh_old: xbh.old,
      actH: simState.actH || 1, actA: simState.actA || 1
    };
    for (var key in target) {
      if (displayState[key] === undefined) displayState[key] = target[key];
      displayState[key] += (target[key] - displayState[key]) * rate;
    }
  }

  function initMicrobes() {
    microbes = [];
    for (var i = 0; i < 60; i++) microbes.push(createMicrobe('heterotroph'));
    for (var i = 0; i < 15; i++) microbes.push(createMicrobe('autotroph'));
    for (var i = 0; i < 8; i++) microbes.push(createMicrobe('filamentous'));
  }
  function createMicrobe(type) {
    var a = AERATION;
    var size = type === 'heterotroph' ? 4 + Math.random() * 3 :
               type === 'filamentous' ? 6 + Math.random() * 4 : 3 + Math.random() * 2;
    return {
      type: type, age: type === 'filamentous' ? 'mature' : (Math.random() < 0.3 ? 'young' : Math.random() < 0.7 ? 'mature' : 'old'),
      x: a.x + 20 + Math.random() * (a.w - 40),
      y: a.y + 20 + Math.random() * (a.h - 40),
      vx: (Math.random() - 0.5) * 0.8, vy: (Math.random() - 0.5) * 0.6,
      size: size, phase: Math.random() * Math.PI * 2,
      trail: [], eating: 0, angle: Math.random() * Math.PI * 2
    };
  }
  function initFlowParticles() {
    flowParticles = [];
    var paths = ['influent', 'aeration_to_clarifier', 'effluent', 'return', 'waste'];
    var counts = [30, 25, 20, 15, 8];
    for (var pi = 0; pi < paths.length; pi++) {
      for (var i = 0; i < counts[pi]; i++) {
        flowParticles.push({
          x: 0, y: 0, progress: Math.random(), path: paths[pi],
          speed: (0.0015 + Math.random() * 0.002) * (pi < 2 ? 1.2 : 1),
          size: 2 + Math.random() * 1.5
        });
      }
    }
  }
  function initSludgeLayers() {
    sludgeLayers = [];
    for (var i = 0; i < 8; i++) {
      sludgeLayers.push({ y: 0.6 + i * 0.05, density: 0.3 + i * 0.08, wave: Math.random() * Math.PI * 2 });
    }
  }

  function getFlowPosition(p) {
    var a = AERATION, c = CLARIFIER;
    if (p.path === 'influent') {
      return { x: 10 + (a.x + 20 - 10) * p.progress, y: a.y + a.h * 0.3 + Math.sin(p.progress * Math.PI * 3) * 3 };
    }
    if (p.path === 'aeration_to_clarifier') {
      var sx = a.x + a.w, sy = a.y + a.h * 0.4;
      var ex = c.cx - c.rx * 0.3, ey = c.cy - c.ry * 0.3;
      var t = p.progress, mt = 1 - t;
      return { x: mt*mt*mt*sx + 3*mt*mt*t*(sx+50) + 3*mt*t*t*(ex-30) + t*t*t*ex,
               y: mt*mt*mt*sy + 3*mt*mt*t*(sy-30) + 3*mt*t*t*(ey-30) + t*t*t*ey };
    }
    if (p.path === 'effluent') {
      return { x: c.cx + c.rx * 0.5 + (W - 10 - c.cx - c.rx * 0.5) * p.progress,
               y: c.cy - c.ry * 0.3 + Math.sin(p.progress * Math.PI * 2) * 2 };
    }
    if (p.path === 'return') {
      var sx = c.cx - c.rx * 0.5, sy = c.cy + c.ry * 0.7;
      var mx = c.cx - c.rx - 30, my = a.y + a.h + 40;
      var ex = a.x + 10, ey = a.y + a.h * 0.8;
      var t = p.progress;
      if (t < 0.5) { var lt = t * 2; return { x: sx + (mx - sx) * lt, y: sy + (my - sy) * lt }; }
      else { var lt = (t - 0.5) * 2; return { x: mx + (ex - mx) * lt, y: my + (ey - my) * lt }; }
    }
    if (p.path === 'waste') {
      return { x: c.cx + c.rx * 0.3 + (c.cx + c.rx + 60 - c.cx - c.rx * 0.3) * p.progress,
               y: c.cy + c.ry * 0.8 + (H - 20 - c.cy - c.ry * 0.8) * p.progress };
    }
    return { x: 0, y: 0 };
  }

  function spawnBubbles() {
    var rate = simParams.aeration_rate, count = Math.floor(rate * 2.5), a = AERATION;
    for (var i = 0; i < count; i++) {
      if (Math.random() < 0.7) {
        bubbles.push({ x: a.x + 30 + Math.random() * (a.w - 60), y: a.y + a.h - 10,
          size: 1.5 + Math.random() * 3.5 * (rate / 2), speed: 0.5 + Math.random() * 1.8 * (rate / 2),
          wobble: Math.random() * Math.PI * 2, opacity: 0.3 + Math.random() * 0.5 });
      }
    }
  }
  function updateBubbles() {
    var a = AERATION;
    for (var i = bubbles.length - 1; i >= 0; i--) {
      var b = bubbles[i]; b.y -= b.speed; b.x += Math.sin(b.wobble + time * 0.05) * 0.4;
      b.wobble += 0.03; b.opacity -= 0.004; b.size *= 0.9985;
      if (b.y < a.y + 10 || b.opacity <= 0) bubbles.splice(i, 1);
    }
    if (bubbles.length > 300) bubbles.splice(0, bubbles.length - 300);
  }
  function spawnSubstrateParticles() {
    var a = AERATION;
    var codR = Math.min(simParams.influent_cod / 600 * 0.4, 0.5);
    var nh4R = Math.min(simParams.influent_nh4n / 60 * 0.2, 0.3);
    if (Math.random() < codR && substrateParticles.length < 150)
      substrateParticles.push({ x: a.x + 15 + Math.random() * (a.w - 30), y: a.y + 15 + Math.random() * (a.h - 30),
        size: 2 + Math.random() * 2.5, life: 1, decay: 0.004 + Math.random() * 0.008,
        type: 'substrate', vx: (Math.random() - 0.5) * 0.2, vy: (Math.random() - 0.5) * 0.15 });
    if (Math.random() < nh4R && substrateParticles.length < 150)
      substrateParticles.push({ x: a.x + 15 + Math.random() * (a.w - 30), y: a.y + 15 + Math.random() * (a.h - 30),
        size: 1.5 + Math.random() * 1.5, life: 1, decay: 0.006 + Math.random() * 0.01,
        type: 'ammonia', vx: (Math.random() - 0.5) * 0.15, vy: (Math.random() - 0.5) * 0.1 });
  }
  function updateSubstrateParticles() {
    for (var i = substrateParticles.length - 1; i >= 0; i--) {
      var p = substrateParticles[i]; p.life -= p.decay; p.size *= 0.998; p.x += p.vx; p.y += p.vy;
      var nearest = null, nd = 60;
      for (var j = 0; j < microbes.length; j++) {
        var m = microbes[j], dx = m.x - p.x, dy = m.y - p.y, dist = Math.sqrt(dx * dx + dy * dy);
        var canEat = (p.type === 'substrate' && m.type === 'heterotroph') || (p.type === 'ammonia' && m.type === 'autotroph');
        if (canEat && dist < nd) { nearest = m; nd = dist; }
      }
      if (nearest && nd < 8) { p.life = 0; nearest.eating = 1.0; nearest.size = Math.min(nearest.size + 0.15, nearest.type === 'heterotroph' ? 9 : 6); }
      else if (nearest) { var dx = nearest.x - p.x, dy = nearest.y - p.y; p.vx += (dx / Math.max(nd, 1)) * 0.02; p.vy += (dy / Math.max(nd, 1)) * 0.02; }
      if (p.life <= 0 || p.size < 0.3) substrateParticles.splice(i, 1);
    }
  }
  function updateMicrobes() {
    var xbhN = displayState.xbh / 4000, xfN = displayState.xf / 1500, xbaN = displayState.xba / 500;
    var tH = Math.floor(25 + xbhN * 80), tA = Math.floor(6 + xbaN * 25), tF = Math.floor(3 + xfN * 25);
    var cH = 0, cA = 0, cF = 0;
    for (var i = 0; i < microbes.length; i++) {
      if (microbes[i].type === 'heterotroph') cH++;
      else if (microbes[i].type === 'autotroph') cA++;
      else cF++;
    }
    if (cH < tH && Math.random() < 0.06) microbes.push(createMicrobe('heterotroph'));
    if (cA < tA && Math.random() < 0.04) microbes.push(createMicrobe('autotroph'));
    if (cF < tF && Math.random() < 0.05) microbes.push(createMicrobe('filamentous'));
    if (cH > tH + 5 && Math.random() < 0.03) { for (var i = 0; i < microbes.length; i++) { if (microbes[i].type === 'heterotroph') { microbes.splice(i, 1); break; } } }
    if (cA > tA + 3 && Math.random() < 0.02) { for (var i = 0; i < microbes.length; i++) { if (microbes[i].type === 'autotroph') { microbes.splice(i, 1); break; } } }
    if (cF > tF + 3 && Math.random() < 0.02) { for (var i = 0; i < microbes.length; i++) { if (microbes[i].type === 'filamentous') { microbes.splice(i, 1); break; } } }

    var a = AERATION, soI = Math.min(displayState.so / 4, 1);
    for (var i = 0; i < microbes.length; i++) {
      var m = microbes[i]; m.phase += 0.03;
      if (m.type === 'filamentous') { m.angle += (Math.random() - 0.5) * 0.05; m.x += m.vx * 0.5 + Math.sin(m.phase) * 0.2; m.y += m.vy * 0.5 + Math.cos(m.phase * 0.7) * 0.15; }
      else { m.x += m.vx + Math.sin(m.phase) * 0.4 * soI; m.y += m.vy + Math.cos(m.phase * 0.7) * 0.3 * soI; }
      if (m.x < a.x + 15) m.vx = Math.abs(m.vx) * 0.8 + 0.1;
      if (m.x > a.x + a.w - 15) m.vx = -Math.abs(m.vx) * 0.8 - 0.1;
      if (m.y < a.y + 15) m.vy = Math.abs(m.vy) * 0.8 + 0.1;
      if (m.y > a.y + a.h - 15) m.vy = -Math.abs(m.vy) * 0.8 - 0.1;
      m.vx *= 0.98; m.vy *= 0.98; m.eating = Math.max(0, m.eating - 0.03);
      m.trail.push({ x: m.x, y: m.y }); if (m.trail.length > 6) m.trail.shift();
      if (m.eating <= 0) { var ms = m.type === 'heterotroph' ? 4 : (m.type === 'filamentous' ? 5 : 3); m.size = Math.max(ms, m.size * 0.999); }
    }
  }
  function updateFlowParticles() {
    for (var i = 0; i < flowParticles.length; i++) {
      var p = flowParticles[i], sm = 1 + simParams.return_ratio * 0.5;
      if (p.path === 'return') sm *= (0.5 + simParams.return_ratio);
      p.progress += p.speed * sm; if (p.progress > 1) p.progress = 0;
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function drawBackground() {
    ctx.fillStyle = '#060e1a'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(37,58,94,0.15)'; ctx.lineWidth = 0.5;
    for (var x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (var y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  function drawAerationTank() {
    var a = AERATION, soN = Math.min(displayState.so / 6, 1);
    var grad = ctx.createLinearGradient(a.x, a.y, a.x, a.y + a.h);
    var r = Math.floor(8 + soN * 35), g = Math.floor(35 + soN * 90), b = Math.floor(70 + soN * 140);
    grad.addColorStop(0, 'rgba(' + (r+25) + ',' + (g+25) + ',' + (b+25) + ',0.65)');
    grad.addColorStop(0.5, 'rgba(' + (r+10) + ',' + (g+10) + ',' + (b+10) + ',0.75)');
    grad.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0.85)');
    ctx.fillStyle = grad; roundRect(a.x, a.y, a.w, a.h, 12); ctx.fill();

    var sw = Math.sin(time * 0.03) * 3;
    ctx.beginPath(); ctx.moveTo(a.x + 12, a.y + 8 + sw);
    for (var x = a.x + 12; x < a.x + a.w - 12; x += 4) ctx.lineTo(x, a.y + 8 + Math.sin((x - a.x) * 0.05 + time * 0.04) * 2 + sw * 0.3);
    ctx.strokeStyle = 'rgba(100,200,255,' + (0.15 + soN * 0.2) + ')'; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.strokeStyle = 'rgba(0,180,216,0.5)'; ctx.lineWidth = 2; roundRect(a.x, a.y, a.w, a.h, 12); ctx.stroke();
    ctx.save(); ctx.shadowColor = 'rgba(0,180,216,0.3)'; ctx.shadowBlur = 8;
    ctx.fillStyle = 'rgba(0,180,216,0.9)'; ctx.font = 'bold 14px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('\u66dd\u6c14\u6c60 Aeration Tank', a.x + a.w / 2, a.y - 10); ctx.restore();
    ctx.fillStyle = 'rgba(0,180,216,0.6)'; ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillText('DO: ' + displayState.so.toFixed(1) + ' mg/L  |  MLSS: ' + Math.round(displayState.mlss) + ' mg/L', a.x + a.w / 2, a.y + a.h + 20);
  }
  function drawClarifier() {
    var c = CLARIFIER;
    ctx.beginPath(); ctx.ellipse(c.cx, c.cy, c.rx, c.ry, 0, 0, Math.PI * 2);
    var grad = ctx.createRadialGradient(c.cx, c.cy - 30, 10, c.cx, c.cy, c.ry);
    grad.addColorStop(0, 'rgba(20,65,110,0.55)'); grad.addColorStop(0.4, 'rgba(15,50,85,0.7)');
    grad.addColorStop(0.7, 'rgba(10,35,65,0.8)'); grad.addColorStop(1, 'rgba(5,20,40,0.9)');
    ctx.fillStyle = grad; ctx.fill();
    for (var i = 0; i < sludgeLayers.length; i++) {
      var l = sludgeLayers[i]; l.wave += 0.01;
      var ly = c.cy - c.ry + c.ry * 2 * (l.y + Math.sin(l.wave) * 0.01);
      var lw = c.rx * (1.2 - (l.y - 0.6) * 1.5); if (lw < 10) continue;
      ctx.beginPath(); ctx.ellipse(c.cx, ly, Math.max(5, lw), c.ry * 0.08, 0, 0, Math.PI);
      ctx.fillStyle = 'rgba(' + Math.floor(90 + l.density * 60) + ',' + Math.floor(55 + l.density * 30) + ',20,' + (l.density * 0.4) + ')'; ctx.fill();
    }
    var sviN = Math.min((displayState.svi - 80) / 300, 1), bulk = displayState.svi > 180;
    var sb = 0.55 + sviN * 0.3, sw = 0.7 + sviN * 0.25;
    ctx.beginPath(); ctx.ellipse(c.cx, c.cy + c.ry * sb, c.rx * sw, c.ry * (0.1 + sviN * 0.2), 0, 0, Math.PI);
    ctx.fillStyle = bulk ? 'rgba(120,70,20,' + (0.35 + sviN * 0.35) + ')' : 'rgba(80,50,20,' + (0.35 + sviN * 0.35) + ')'; ctx.fill();
    if (bulk) {
      ctx.beginPath(); ctx.ellipse(c.cx, c.cy + c.ry * (sb - 0.15), c.rx * (sw - 0.1), c.ry * (0.06 + sviN * 0.1), 0, 0, Math.PI);
      ctx.fillStyle = 'rgba(140,80,20,0.25)'; ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(c.cx, c.cy, c.rx, c.ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = bulk ? 'rgba(230,100,50,0.5)' : 'rgba(46,196,182,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.shadowColor = bulk ? 'rgba(230,100,50,0.3)' : 'rgba(46,196,182,0.3)'; ctx.shadowBlur = 8;
    ctx.fillStyle = bulk ? 'rgba(230,100,50,0.9)' : 'rgba(46,196,182,0.9)';
    ctx.font = 'bold 14px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(bulk ? '\u4e8c\u6c89\u6c60 [\u6c61\u6ce5\u81a8\u80c0!]' : '\u4e8c\u6c89\u6c60 Clarifier', c.cx, c.cy - c.ry - 10); ctx.restore();
    ctx.fillStyle = bulk ? 'rgba(230,100,50,0.7)' : 'rgba(46,196,182,0.6)'; ctx.font = '11px "Segoe UI", sans-serif';
    ctx.fillText('SVI: ' + Math.round(displayState.svi) + '  TSS: ' + displayState.eff_tss.toFixed(0) + ' mg/L', c.cx, c.cy + c.ry + 20);
  }
  function drawBubbles() {
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i]; ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(0.5, b.size), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150,220,255,' + (b.opacity * 0.5) + ')'; ctx.fill();
      if (b.size > 2) { ctx.beginPath(); ctx.arc(b.x - b.size * 0.25, b.y - b.size * 0.25, Math.max(0.3, b.size * 0.25), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220,245,255,' + (b.opacity * 0.3) + ')'; ctx.fill(); }
    }
  }
  function drawMicrobes() {
    for (var i = 0; i < microbes.length; i++) {
      var m = microbes[i], pulse = 0.7 + Math.sin(m.phase * 2) * 0.3, eg = m.eating;
      if (m.trail.length > 1) {
        ctx.beginPath(); ctx.moveTo(m.trail[0].x, m.trail[0].y);
        for (var t = 1; t < m.trail.length; t++) ctx.lineTo(m.trail[t].x, m.trail[t].y);
        ctx.strokeStyle = m.type === 'heterotroph' ? 'rgba(0,200,100,0.08)' : m.type === 'autotroph' ? 'rgba(180,80,255,0.08)' : 'rgba(200,160,60,0.06)';
        ctx.lineWidth = 1; ctx.stroke();
      }
      if (m.type === 'filamentous') {
        var len = m.size * 3, wig = Math.sin(m.phase * 3) * 0.3;
        ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle);
        ctx.beginPath(); ctx.moveTo(-len/2, 0); ctx.quadraticCurveTo(0, wig * len * 0.3, len/2, 0);
        ctx.strokeStyle = 'rgba(200,160,60,' + (pulse * 0.7) + ')'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-len * 0.4, -2); ctx.quadraticCurveTo(0, wig * len * 0.2 - 2, len * 0.4, -2);
        ctx.strokeStyle = 'rgba(230,190,90,' + (pulse * 0.3) + ')'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(1, m.size), 0, Math.PI * 2);
        if (m.type === 'heterotroph') {
          var gv = Math.floor(180 + eg * 75); ctx.fillStyle = 'rgba(0,' + gv + ',100,' + (pulse * 0.75) + ')'; ctx.fill();
          ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(1, m.size * 1.4), 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(0,200,100,' + (pulse * 0.15 + eg * 0.2) + ')'; ctx.lineWidth = 0.8; ctx.stroke();
        } else {
          var bv = Math.floor(180 + eg * 75); ctx.fillStyle = 'rgba(180,80,' + bv + ',' + (pulse * 0.75) + ')'; ctx.fill();
          ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(1, m.size * 1.4), 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(180,80,255,' + (pulse * 0.15 + eg * 0.2) + ')'; ctx.lineWidth = 0.8; ctx.stroke();
        }
        if (eg > 0.3) { ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(1, m.size * 2), 0, Math.PI * 2);
          ctx.fillStyle = m.type === 'heterotroph' ? 'rgba(0,255,120,' + (eg * 0.08) + ')' : 'rgba(220,120,255,' + (eg * 0.08) + ')'; ctx.fill(); }
      }
    }
  }
  function drawSubstrateParticles() {
    for (var i = 0; i < substrateParticles.length; i++) {
      var p = substrateParticles[i]; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
      ctx.fillStyle = p.type === 'substrate' ? 'rgba(240,168,48,' + (p.life * 0.55) + ')' : 'rgba(100,180,255,' + (p.life * 0.45) + ')'; ctx.fill();
    }
  }
  function drawFlowPipes() {
    var a = AERATION, c = CLARIFIER; ctx.lineWidth = 3; ctx.setLineDash([6, 4]);
    ctx.strokeStyle = 'rgba(240,168,48,0.35)'; ctx.beginPath(); ctx.moveTo(10, a.y + a.h * 0.3); ctx.lineTo(a.x, a.y + a.h * 0.3); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,180,216,0.3)'; ctx.beginPath(); ctx.moveTo(a.x + a.w, a.y + a.h * 0.4); ctx.quadraticCurveTo(a.x + a.w + 50, a.y + a.h * 0.2, c.cx - c.rx * 0.3, c.cy - c.ry * 0.5); ctx.stroke();
    ctx.strokeStyle = 'rgba(46,196,182,0.3)'; ctx.beginPath(); ctx.moveTo(c.cx + c.rx * 0.6, c.cy - c.ry * 0.3); ctx.lineTo(W - 10, c.cy - c.ry * 0.3); ctx.stroke();
    ctx.strokeStyle = 'rgba(180,80,255,0.3)'; ctx.beginPath(); ctx.moveTo(c.cx - c.rx * 0.5, c.cy + c.ry * 0.7); ctx.quadraticCurveTo(c.cx - c.rx - 30, a.y + a.h + 40, a.x + 10, a.y + a.h * 0.8); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,57,70,0.25)'; ctx.beginPath(); ctx.moveTo(c.cx + c.rx * 0.3, c.cy + c.ry * 0.8); ctx.lineTo(c.cx + c.rx + 60, H - 20); ctx.stroke();
    ctx.setLineDash([]);
  }
  function drawFlowParticles() {
    for (var i = 0; i < flowParticles.length; i++) {
      var p = flowParticles[i], pos = getFlowPosition(p);
      ctx.beginPath(); ctx.arc(pos.x, pos.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.path === 'influent' ? 'rgba(240,168,48,0.7)' : p.path === 'effluent' ? 'rgba(46,196,182,0.7)' :
                      p.path === 'return' ? 'rgba(180,80,255,0.6)' : p.path === 'waste' ? 'rgba(230,57,70,0.5)' : 'rgba(0,180,216,0.6)';
      ctx.fill();
    }
  }
  function drawFlowLabels() {
    var a = AERATION, c = CLARIFIER;
    ctx.font = '10px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(240,168,48,0.85)'; ctx.fillText('\u8fdb\u6c34', 30, a.y + a.h * 0.3 - 12);
    ctx.font = '9px "Segoe UI", sans-serif'; ctx.fillText('COD:' + simParams.influent_cod + ' NH\u2084\u207A:' + simParams.influent_nh4n, 30, a.y + a.h * 0.3 + 14);
    ctx.font = '10px "Segoe UI", sans-serif'; ctx.fillStyle = 'rgba(46,196,182,0.85)'; ctx.fillText('\u51fa\u6c34', W - 30, c.cy - c.ry * 0.3 - 10);
    ctx.font = '9px "Segoe UI", sans-serif'; ctx.fillText('COD:' + displayState.cod_effluent.toFixed(1) + ' TSS:' + displayState.eff_tss.toFixed(0), W - 30, c.cy - c.ry * 0.3 + 14);
    ctx.font = '10px "Segoe UI", sans-serif'; ctx.fillStyle = 'rgba(180,80,255,0.75)';
    ctx.fillText('\u56de\u6d41 R/Q=' + simParams.return_ratio.toFixed(2), c.cx - c.rx - 15, a.y + a.h + 55);
    ctx.fillStyle = 'rgba(230,57,70,0.65)'; ctx.fillText('\u5269\u4f59\u6c61\u6ce5', c.cx + c.rx + 30, H - 10);
  }
  function drawGauge(x, y, r, value, maxVal, label, color, unit) {
    var sa = Math.PI * 0.75, ea = Math.PI * 2.25, rng = ea - sa;
    var va = sa + (Math.min(value, maxVal) / maxVal) * rng;
    ctx.beginPath(); ctx.arc(x, y, r, sa, ea); ctx.strokeStyle = 'rgba(37,58,94,0.6)'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r, sa, va); ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x + Math.cos(va) * (r - 2), y + Math.sin(va) * (r - 2), 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = color; ctx.font = 'bold 16px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(value.toFixed(1) + unit, x, y + 4);
    ctx.fillStyle = 'rgba(224,232,240,0.6)'; ctx.font = '9px "Segoe UI", sans-serif'; ctx.fillText(label, x, y + r + 14);
  }
  function drawMiniBar(x, y, value, color) {
    var w = 50, h = 6; ctx.fillStyle = 'rgba(37,58,94,0.5)'; roundRect(x, y, w, h, 3); ctx.fill();
    ctx.fillStyle = color; roundRect(x, y, Math.max(1, (value / 100) * w), h, 3); ctx.fill();
  }
  function drawLegend() {
    var lx = 50, ly = H - 65;
    ctx.fillStyle = 'rgba(10,18,35,0.85)'; roundRect(lx - 10, ly - 10, 380, 60, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(37,58,94,0.4)'; ctx.lineWidth = 1; roundRect(lx - 10, ly - 10, 380, 60, 8); ctx.stroke();
    ctx.beginPath(); ctx.arc(lx + 6, ly + 8, 5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,200,100,0.7)'; ctx.fill();
    ctx.fillStyle = 'rgba(224,232,240,0.75)'; ctx.font = '11px "Segoe UI", sans-serif'; ctx.textAlign = 'left'; ctx.fillText('\u5f02\u517b\u83cc', lx + 18, ly + 12);
    ctx.beginPath(); ctx.arc(lx + 6, ly + 30, 4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(180,80,255,0.7)'; ctx.fill(); ctx.fillText('\u81ea\u517b\u83cc', lx + 18, ly + 34);
    ctx.beginPath(); ctx.moveTo(lx + 2, ly + 48); ctx.lineTo(lx + 12, ly + 48); ctx.strokeStyle = 'rgba(200,160,60,0.7)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.stroke(); ctx.fillText('\u4e1d\u72b6\u83cc', lx + 18, ly + 52);
    ctx.beginPath(); ctx.arc(lx + 105, ly + 8, 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(240,168,48,0.6)'; ctx.fill(); ctx.fillText('\u5e95\u7269(COD)', lx + 115, ly + 12);
    ctx.beginPath(); ctx.arc(lx + 105, ly + 30, 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(100,180,255,0.5)'; ctx.fill(); ctx.fillText('\u6c28\u6c2e', lx + 115, ly + 34);
    var svi = displayState.svi, sviC = svi < 150 ? '#2ec4b6' : svi < 250 ? '#f4845f' : '#e63946';
    ctx.fillStyle = sviC; ctx.font = 'bold 11px "Segoe UI", sans-serif'; ctx.fillText('SVI: ' + Math.round(svi), lx + 190, ly + 15);
    ctx.fillStyle = 'rgba(224,232,240,0.75)'; ctx.font = '10px "Segoe UI", sans-serif';
    ctx.fillText(svi < 150 ? '\u6c89\u964d\u826f\u597d' : svi < 250 ? '\u8f7b\u5fae\u81a8\u80c0' : '\u4e25\u91cd\u81a8\u80c0', lx + 190, ly + 34);
    var aH = displayState.actH || 1;
    ctx.fillText('\u6d3b\u6027\u7cfb\u6570: ' + aH.toFixed(2), lx + 190, ly + 52);
  }
  function drawIndicators() {
    var ix = W - 240, iy = 400;
    ctx.fillStyle = 'rgba(10,18,35,0.9)'; roundRect(ix - 10, iy - 10, 230, 115, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(37,58,94,0.4)'; ctx.lineWidth = 1; roundRect(ix - 10, iy - 10, 230, 115, 8); ctx.stroke();
    drawGauge(ix + 55, iy + 32, 28, displayState.cod_removal, 100, 'COD\u53bb\u9664\u7387', '#00b4d8', '%');
    drawGauge(ix + 170, iy + 32, 28, displayState.nh4n_removal, 100, 'NH\u2084\u207A-N\u53bb\u9664\u7387', '#2ec4b6', '%');
    ctx.font = '10px "Segoe UI", sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(224,232,240,0.6)';
    ctx.fillText('\u66dd\u6c14\u91cf: ' + simParams.aeration_rate.toFixed(1) + ' m\u00b3/h', ix, iy + 75);
    ctx.fillText('DO: ' + displayState.so.toFixed(1) + ' mg/L', ix + 120, iy + 75);
    var aH = simState.rGrowthH ? Math.min(simState.rGrowthH / 50, 1) : 0;
    var aA = simState.rGrowthA ? Math.min(simState.rGrowthA / 10, 1) : 0;
    ctx.fillText('\u5f02\u517b\u6d3b\u6027:', ix, iy + 92); drawMiniBar(ix + 55, iy + 85, aH * 100, '#00c864');
    ctx.fillText('\u81ea\u517b\u6d3b\u6027:', ix + 120, iy + 92); drawMiniBar(ix + 175, iy + 85, aA * 100, '#b050ff');
  }

  var lastFrameTime = 0;
  function render(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    var fd = Math.min((timestamp - lastFrameTime) / 1000, 0.1); lastFrameTime = timestamp;
    time++; simAccum += fd * 60;
    while (simAccum >= 1) { simAccum -= 1; runTransientStep(SIM_DT); }
    lerpDisplay(fd);
    spawnBubbles(); spawnSubstrateParticles(); updateBubbles(); updateSubstrateParticles(); updateMicrobes(); updateFlowParticles();
    drawBackground(); drawFlowPipes(); drawFlowParticles(); drawAerationTank(); drawClarifier();
    drawBubbles(); drawSubstrateParticles(); drawMicrobes(); drawFlowLabels(); drawLegend(); drawIndicators();
    if (window.onCanvasStateUpdate) window.onCanvasStateUpdate(displayState);
    requestAnimationFrame(render);
  }

  window.canvasSimState = simState;
  window.canvasSetParams = function(params) {
    for (var key in params) { if (simParams.hasOwnProperty(key)) simParams[key] = params[key]; }
  };
  window.initCanvas = function() { initMicrobes(); initFlowParticles(); initSludgeLayers(); requestAnimationFrame(render); };
})();
