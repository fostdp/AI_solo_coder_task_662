const T_REF = 20;

class TemperatureModel {
  constructor() {
    this.thetaGrowth = 1.072;
    this.thetaDecay = 1.029;
    this.thetaHydrolysis = 1.041;
    this.thetaAmmonification = 1.08;
    this.T_MAX = 40;
    this.T_OPT_H = 30;
    this.T_OPT_A = 28;
    this.T_OPT_F = 25;
  }

  growthFactor(T, type) {
    var T_opt = type === 'A' ? this.T_OPT_A : (type === 'F' ? this.T_OPT_F : this.T_OPT_H);
    var theta = this.thetaGrowth;
    var arrhenius = Math.pow(theta, T - T_REF);
    if (T > T_opt) {
      var inhibition = Math.exp(-0.11 * Math.pow(T - T_opt, 2));
      return arrhenius * inhibition;
    }
    return arrhenius;
  }

  decayFactor(T) {
    return Math.pow(this.thetaDecay, T - T_REF);
  }

  hydrolysisFactor(T) {
    return Math.pow(this.thetaHydrolysis, T - T_REF);
  }

  ammonificationFactor(T) {
    return Math.pow(this.thetaAmmonification, T - T_REF);
  }
}

class MonodKinetics {
  static monod(S, K) {
    return S / (K + S);
  }

  static DOInhibition(So, KOH) {
    return So / (KOH + So);
  }

  static NitrificationSwitch(So, KOA_nit) {
    return So / (KOA_nit + So);
  }

  static FilamentDOAdvantage(So) {
    return 1 / (1 + Math.exp((So - 0.3) * 10));
  }

  static FilamentFMAdvantage(F_M) {
    return 1 / (1 + Math.exp((F_M - 30) * -0.1));
  }

  static HighTempInhibition(T, T_opt) {
    if (T <= T_opt) return 1;
    return Math.exp(-0.11 * Math.pow(T - T_opt, 2));
  }
}

class BiomassPool {
  constructor(name, total, ageDistribution) {
    this.name = name;
    var dist = ageDistribution || [0.3, 0.5, 0.2];
    this.young = total * dist[0];
    this.mature = total * dist[1];
    this.old = total * dist[2];
  }

  get total() {
    return this.young + this.mature + this.old;
  }

  get activityFactor() {
    var t = this.total;
    if (t < 0.01) return 0;
    return (this.young * 1.15 + this.mature * 1.0 + this.old * 0.55) / t;
  }

  get decayFactor() {
    var t = this.total;
    if (t < 0.01) return 1;
    return (this.young * 0.5 + this.mature * 1.0 + this.old * 1.6) / t;
  }

  transition(srt, dt) {
    if (srt <= 0) return;
    var rate = 3 / srt;
    var youngToMature = this.young * rate * dt;
    var matureToOld = this.mature * rate * dt;
    this.young -= youngToMature;
    this.mature += youngToMature - matureToOld;
    this.old += matureToOld;
    if (this.young < 0) this.young = 0;
    if (this.mature < 0) this.mature = 0;
  }
}

class SettlingModel {
  constructor() {
    this.v0 = 7.0;
    this.r_vesilind = 0.5;
    this.SVI_base = 80;
    this.SVI_filCoeff = 250;
    this.SVI_doCoeff = 80;
  }

  computeSVI(xf, xbh, DO_switch_nit) {
    var filRatio = xf / (xbh + 0.001);
    var svi = this.SVI_base + filRatio * this.SVI_filCoeff + (1 - DO_switch_nit) * this.SVI_doCoeff;
    return Math.max(60, Math.min(450, svi));
  }

  settlingVelocity(MLSS_gL, SVI) {
    var v0_adj = this.v0 * (150 / Math.max(SVI, 60));
    var r_adj = this.r_vesilind * (SVI / 150);
    return v0_adj * Math.exp(-r_adj * MLSS_gL);
  }

  effluentTSS(MLSS_gL, overflowRate, SVI) {
    var vs = this.settlingVelocity(MLSS_gL, SVI);
    var OR = overflowRate;
    var removalFraction = Math.min(0.9999, vs / (vs + OR + 0.001));
    var effTSS = 5 + MLSS_gL * 1000 * (1 - removalFraction) * 0.003;
    if (SVI > 200) {
      effTSS += (SVI - 200) * 0.25;
    }
    if (SVI > 300) {
      effTSS += (SVI - 300) * 0.5;
    }
    return Math.max(5, Math.min(150, effTSS));
  }
}

class BioreactorConfig {
  constructor() {
    this.YA = 0.24;
    this.YH = 0.67;
    this.YF = 0.5;
    this.fP = 0.08;
    this.iXB = 0.086;
    this.iXP = 0.06;

    this.muH = 3.0;
    this.KS = 20.0;
    this.KOH = 0.2;
    this.bH = 0.62;

    this.muA = 0.8;
    this.KNH = 1.0;
    this.KOA_nit = 1.2;
    this.bA = 0.04;

    this.muF = 1.2;
    this.KS_F = 5.0;
    this.KOH_F = 0.05;
    this.bF = 0.3;

    this.ka = 0.08;
    this.kh = 1.5;
    this.KX = 0.03;

    this.Q = 100;
    this.So_sat_base = 2.0;
    this.So_sat_coeff = 2.5;
    this.kla_coeff = 8;
  }
}

class BioreactorState {
  constructor() {
    this.xbh = new BiomassPool('Xbh', 1500, [0.3, 0.5, 0.2]);
    this.xba = new BiomassPool('Xba', 150, [0.25, 0.5, 0.25]);
    this.xf = new BiomassPool('Xf', 100, [0.4, 0.4, 0.2]);
    this.xs = 300;
    this.xi = 45;
    this.ss_sub = 5;
    this.si = 30;
    this.so = 2.0;
    this.sno = 5;
    this.snh = 2;
    this.snd = 1;
    this.xnd = 5;

    this.cod_effluent = 0;
    this.cod_removal = 0;
    this.nh4n_effluent = 0;
    this.nh4n_removal = 0;
    this.mlss = 1950;
    this.svi = 120;
    this.eff_tss = 5;
    this.rates = {};
  }

  toFlat() {
    return {
      xbh_young: this.xbh.young,
      xbh_mature: this.xbh.mature,
      xbh_old: this.xbh.old,
      xba_young: this.xba.young,
      xba_mature: this.xba.mature,
      xba_old: this.xba.old,
      xf_young: this.xf.young,
      xf_mature: this.xf.mature,
      xf_old: this.xf.old,
      xbh: this.xbh.total,
      xba: this.xba.total,
      xf: this.xf.total,
      xs: this.xs,
      xi: this.xi,
      ss_sub: this.ss_sub,
      si: this.si,
      so: this.so,
      sno: this.sno,
      snh: this.snh,
      snd: this.snd,
      xnd: this.xnd,
      cod_effluent: this.cod_effluent,
      cod_removal: this.cod_removal,
      nh4n_effluent: this.nh4n_effluent,
      nh4n_removal: this.nh4n_removal,
      mlss: this.mlss,
      svi: this.svi,
      eff_tss: this.eff_tss
    };
  }

  static fromFlat(flat) {
    var s = new BioreactorState();
    if (flat.xbh_young !== undefined) {
      s.xbh = new BiomassPool('Xbh', 0);
      s.xbh.young = flat.xbh_young || 450;
      s.xbh.mature = flat.xbh_mature || 750;
      s.xbh.old = flat.xbh_old || 300;
    } else {
      var totalXbh = flat.xbh || 1500;
      s.xbh = new BiomassPool('Xbh', totalXbh, [0.3, 0.5, 0.2]);
    }
    if (flat.xba_young !== undefined) {
      s.xba = new BiomassPool('Xba', 0);
      s.xba.young = flat.xba_young || 37.5;
      s.xba.mature = flat.xba_mature || 75;
      s.xba.old = flat.xba_old || 37.5;
    } else {
      var totalXba = flat.xba || 150;
      s.xba = new BiomassPool('Xba', totalXba, [0.25, 0.5, 0.25]);
    }
    if (flat.xf_young !== undefined) {
      s.xf = new BiomassPool('Xf', 0);
      s.xf.young = flat.xf_young || 40;
      s.xf.mature = flat.xf_mature || 40;
      s.xf.old = flat.xf_old || 20;
    } else {
      var totalXf = flat.xf || 100;
      s.xf = new BiomassPool('Xf', totalXf, [0.4, 0.4, 0.2]);
    }
    s.xs = flat.xs || 300;
    s.xi = flat.xi || 45;
    s.ss_sub = flat.ss_sub || 5;
    s.si = flat.si || 30;
    s.so = flat.so || 2.0;
    s.sno = flat.sno || 5;
    s.snh = flat.snh || 2;
    s.snd = flat.snd || 1;
    s.xnd = flat.xnd || 5;
    s.svi = flat.svi || 120;
    s.eff_tss = flat.eff_tss || 5;
    return s;
  }
}

class BioreactorModel {
  constructor(config) {
    this.cfg = config || new BioreactorConfig();
    this.temp = new TemperatureModel();
    this.settling = new SettlingModel();
    this.state = new BioreactorState();
  }

  setState(flat) {
    this.state = BioreactorState.fromFlat(flat);
  }

  getState() {
    return this.state.toFlat();
  }

  computeRates(params) {
    var cfg = this.cfg;
    var s = this.state;
    var T = params.temperature || 20;

    var muH_eff = cfg.muH * this.temp.growthFactor(T, 'H');
    var muA_eff = cfg.muA * this.temp.growthFactor(T, 'A');
    var muF_eff = cfg.muF * this.temp.growthFactor(T, 'F');
    var bH_eff = cfg.bH * this.temp.decayFactor(T);
    var bA_eff = cfg.bA * this.temp.decayFactor(T);
    var bF_eff = cfg.bF * this.temp.decayFactor(T);
    var kh_eff = cfg.kh * this.temp.hydrolysisFactor(T);
    var ka_eff = cfg.ka * this.temp.ammonificationFactor(T);

    var actH = s.xbh.activityFactor;
    var actA = s.xba.activityFactor;
    var decH = s.xbh.decayFactor;
    var decA = s.xba.decayFactor;
    var decF = s.xf.decayFactor;

    var xbhTotal = s.xbh.total;
    var xbaTotal = s.xba.total;
    var xfTotal = s.xf.total;

    var monodH = MonodKinetics.monod(s.ss_sub, cfg.KS) *
                 MonodKinetics.DOInhibition(s.so, cfg.KOH);
    var DO_switch_nit = MonodKinetics.NitrificationSwitch(s.so, cfg.KOA_nit);
    var monodA = MonodKinetics.monod(s.snh, cfg.KNH) * DO_switch_nit;

    var DO_switch_fav = MonodKinetics.FilamentDOAdvantage(s.so);
    var F_M = s.ss_sub / (xbhTotal + 0.001);
    var F_M_fav = MonodKinetics.FilamentFMAdvantage(F_M);
    var filamentAdv = DO_switch_fav * 0.7 + F_M_fav * 0.3;
    var monodF = MonodKinetics.monod(s.ss_sub, cfg.KS_F) *
                 MonodKinetics.DOInhibition(s.so, cfg.KOH_F);

    var rGrowthH = muH_eff * monodH * xbhTotal * actH;
    var rGrowthA = muA_eff * monodA * xbaTotal * actA;
    var rGrowthF = muF_eff * monodF * xfTotal * (0.8 + filamentAdv * 0.6);

    var rDecayH = bH_eff * xbhTotal * decH;
    var rDecayA = bA_eff * xbaTotal * decA;
    var rDecayF = bF_eff * xfTotal * decF;

    var rHydrolysis = kh_eff * (s.xs / (cfg.KX * (xbhTotal + xfTotal) + s.xs)) * monodH * xbhTotal;
    var rAmmonification = ka_eff * s.snd;

    var OUR = (1 - cfg.YH) / cfg.YH * rGrowthH
            + (4.57 - cfg.YA) / cfg.YA * rGrowthA
            + (1 - cfg.YF) / cfg.YF * rGrowthF;

    return {
      rGrowthH, rGrowthA, rGrowthF,
      rDecayH, rDecayA, rDecayF,
      rHydrolysis, rAmmonification, OUR,
      monodH, monodA, monodF,
      DO_switch_nit, filamentAdv,
      muH_eff, muA_eff, muF_eff,
      bH_eff, bA_eff, bF_eff,
      actH, actA, decH, decA, decF,
      F_M
    };
  }

  step(params, dtHours) {
    var cfg = this.cfg;
    var s = this.state;
    var dt = dtHours / 24;
    var R = params.return_ratio || 0.5;
    var Qa = params.aeration_rate || 2.0;
    var CODin = params.influent_cod || 300;
    var NH4Nin = params.influent_nh4n || 35;
    var hrt = params.hrt || 6;
    var srt = params.srt || 10;
    var T = params.temperature || 20;

    var Q = cfg.Q;
    var V = Q * hrt / 24;
    var QR = R * Q;
    var QW = Q / srt;
    var So_sat = cfg.So_sat_base + Qa * cfg.So_sat_coeff;
    var Ss_in = CODin * 0.35 - 30;

    var XR_flow = Math.max(QR + QW, 1);
    var concFactor = (Q + QR) / XR_flow;

    var xbhTotal = s.xbh.total;
    var xbaTotal = s.xba.total;
    var xfTotal = s.xf.total;

    var XR_xbh = xbhTotal * concFactor;
    var XR_xba = xbaTotal * concFactor;
    var XR_xs = s.xs * concFactor;
    var XR_xf = xfTotal * concFactor;
    var XR_xi = s.xi * concFactor;
    var XR_xnd = s.xnd * concFactor;

    var rates = this.computeRates(params);
    s.rates = rates;

    var dSs = (Q * Ss_in + QR * s.ss_sub - (Q + QR) * s.ss_sub) / V
              - rates.rGrowthH / cfg.YH - rates.rGrowthF / cfg.YF
              + rates.rHydrolysis;
    var dXs = (Q * CODin * 0.5 + QR * XR_xs - (Q + QR) * s.xs) / V
              + (1 - cfg.fP) * rates.rDecayH + (1 - cfg.fP) * rates.rDecayA
              + (1 - cfg.fP) * rates.rDecayF - rates.rHydrolysis;
    var dXi = (QR * XR_xi - (Q + QR) * s.xi) / V
              + cfg.fP * (rates.rDecayH + rates.rDecayA + rates.rDecayF);
    var dXbh_young = rates.rGrowthH;
    var dXbh_decay = rates.rDecayH;
    var dXbh = (QR * XR_xbh - (Q + QR) * xbhTotal) / V + rates.rGrowthH - rates.rDecayH;
    var dXba = (QR * XR_xba - (Q + QR) * xbaTotal) / V + rates.rGrowthA - rates.rDecayA;
    var dXf = (QR * XR_xf - (Q + QR) * xfTotal) / V + rates.rGrowthF - rates.rDecayF;
    var kla = Qa * cfg.kla_coeff;
    var dSo = kla * 24 * (So_sat - s.so) - rates.OUR;
    var dSnh = (Q * NH4Nin + QR * s.snh - (Q + QR) * s.snh) / V
               - cfg.iXB * rates.rGrowthH
               - (1 / cfg.YA + cfg.iXB) * rates.rGrowthA
               + cfg.iXB * rates.rDecayH
               + cfg.iXB * rates.rDecayF
               + rates.rAmmonification;
    var dSno = (QR * s.sno - (Q + QR) * s.sno) / V + rates.rGrowthA / cfg.YA;
    var dSnd = (Q * CODin * 0.01 + QR * s.snd - (Q + QR) * s.snd) / V
               - rates.rAmmonification;
    var dXnd = (Q * CODin * 0.02 + QR * XR_xnd - (Q + QR) * s.xnd) / V
               + cfg.iXB * rates.rDecayH + cfg.iXB * rates.rDecayF
               - rates.rAmmonification;

    s.ss_sub = Math.max(0.01, s.ss_sub + dSs * dt);
    s.xs = Math.max(0.01, s.xs + dXs * dt);
    s.xi = Math.max(0.01, s.xi + dXi * dt);
    s.so = Math.max(0.01, Math.min(So_sat, s.so + dSo * dt));
    s.snh = Math.max(0.01, s.snh + dSnh * dt);
    s.sno = Math.max(0.01, s.sno + dSno * dt);
    s.snd = Math.max(0.01, s.snd + dSnd * dt);
    s.xnd = Math.max(0.01, s.xnd + dXnd * dt);

    s.xbh.young += dXbh_young * dt;
    s.xbh.mature += (dXbh - dXbh_young + dXbh_decay * 0.3) * dt * (s.xbh.mature / (xbhTotal + 0.001));
    s.xbh.old += (-dXbh_decay * 1.3) * dt * (s.xbh.old / (xbhTotal + 0.001));
    s.xbh.transition(srt, dt);
    s.xbh.young = Math.max(1, s.xbh.young);
    s.xbh.mature = Math.max(1, s.xbh.mature);
    s.xbh.old = Math.max(1, s.xbh.old);

    s.xba.young += rates.rGrowthA * dt;
    s.xba.mature += (dXba - rates.rGrowthA + rates.rDecayA * 0.3) * dt * (s.xba.mature / (xbaTotal + 0.001));
    s.xba.old += (-rates.rDecayA * 1.3) * dt * (s.xba.old / (xbaTotal + 0.001));
    s.xba.transition(srt, dt);
    s.xba.young = Math.max(0.5, s.xba.young);
    s.xba.mature = Math.max(0.5, s.xba.mature);
    s.xba.old = Math.max(0.5, s.xba.old);

    s.xf.young += rates.rGrowthF * dt;
    s.xf.mature += (dXf - rates.rGrowthF + rates.rDecayF * 0.3) * dt * (s.xf.mature / (xfTotal + 0.001));
    s.xf.old += (-rates.rDecayF * 1.3) * dt * (s.xf.old / (xfTotal + 0.001));
    s.xf.transition(srt, dt);
    s.xf.young = Math.max(0.5, s.xf.young);
    s.xf.mature = Math.max(0.5, s.xf.mature);
    s.xf.old = Math.max(0.5, s.xf.old);

    var svi = this.settling.computeSVI(xfTotal, xbhTotal, rates.DO_switch_nit);
    s.svi = svi;
    var overflowRate = Q / 50;
    var mlss = s.xbh.total + s.xba.total + s.xs + s.xf.total + s.xi;
    s.mlss = mlss;
    s.eff_tss = this.settling.effluentTSS(mlss * 0.7 / 1000, overflowRate, svi);

    s.cod_effluent = s.si + s.ss_sub + s.xi * 0.01 + s.eff_tss * 1.2;
    s.cod_removal = Math.max(0, Math.min(99.9, ((CODin - s.cod_effluent) / CODin) * 100));
    s.nh4n_effluent = s.snh;
    s.nh4n_removal = Math.max(0, Math.min(99.9, ((NH4Nin - s.snh) / NH4Nin) * 100));

    return this.getState();
  }

  simulateSteady(params) {
    var s = this.state;
    var T = params.temperature || 20;
    var srt = params.srt || 10;
    var Qa = params.aeration_rate || 2.0;
    var CODin = params.influent_cod || 300;
    var NH4Nin = params.influent_nh4n || 35;
    var hrt = params.hrt || 6;

    var So_sat = this.cfg.So_sat_base + Qa * this.cfg.So_sat_coeff;
    var So = Math.min(So_sat, 1.0 + Qa * 0.8);

    var muH_eff = this.cfg.muH * this.temp.growthFactor(T, 'H');
    var muA_eff = this.cfg.muA * this.temp.growthFactor(T, 'A');
    var bH_eff = this.cfg.bH * this.temp.decayFactor(T);
    var bA_eff = this.cfg.bA * this.temp.decayFactor(T);
    var bF_eff = this.cfg.bF * this.temp.decayFactor(T);

    var fDO_H = So / (this.cfg.KOH + So);
    var DO_switch_nit = So / (this.cfg.KOA_nit + So);

    var muNetH = muH_eff * fDO_H - bH_eff;
    var muNetA = muA_eff * DO_switch_nit - bA_eff;

    var Ss, Snh;
    if (muNetH > 1 / srt) {
      var monodS = (1 / srt + bH_eff) / (muH_eff * fDO_H);
      Ss = monodS < 1 ? this.cfg.KS * monodS / (1 - monodS) : this.cfg.KS * 10;
    } else {
      Ss = CODin * 0.35;
    }
    Ss = Math.max(0.5, Math.min(Ss, CODin * 0.35));

    if (muNetA > 1 / srt) {
      var monodNH4 = (1 / srt + bA_eff) / (muA_eff * DO_switch_nit);
      Snh = monodNH4 < 1 ? this.cfg.KNH * monodNH4 / (1 - monodNH4) : NH4Nin;
    } else {
      Snh = NH4Nin * 0.9;
    }
    Snh = Math.max(0.1, Math.min(Snh, NH4Nin));

    var DO_switch_fav = MonodKinetics.FilamentDOAdvantage(So);
    var F_M = Ss / 2000;
    var F_M_fav = MonodKinetics.FilamentFMAdvantage(F_M);
    var filAdv = DO_switch_fav * 0.7 + F_M_fav * 0.3;

    var COD_removed = CODin * 0.85 - Ss - 30;
    var Xbh = Math.max(100, (this.cfg.YH * COD_removed * srt) / (hrt / 24 * (1 + bH_eff * srt)));
    var nh4nOx = NH4Nin - Snh;
    var Xba = Math.max(10, (this.cfg.YA * nh4nOx * srt) / (hrt / 24 * (1 + bA_eff * srt)));
    var Xs = Math.max(50, (1 - this.cfg.fP) * (bH_eff * Xbh + bA_eff * Xba) * srt);
    var Xf = Math.max(50, Xbh * 0.08 + filAdv * 600 + (So < 0.5 ? (0.5 - So) * 400 : 0));
    var Xi = CODin * 0.15;

    var codEff = 15 + Ss + Xi * 0.01;
    var nh4nEff = Snh;
    var MLSS = Xbh + Xba + Xs + Xf + Xi;
    var Sno = Math.min(NH4Nin, nh4nOx / (4.57 - this.cfg.YA) * this.cfg.YA);

    var svi = this.settling.computeSVI(Xf, Xbh, DO_switch_nit);
    var effTSS = this.settling.effluentTSS(MLSS * 0.7 / 1000, this.cfg.Q / 50, svi);

    var codEffTotal = codEff + effTSS * 1.2;
    return {
      cod_effluent: Math.round(codEffTotal * 100) / 100,
      cod_removal: Math.round(Math.max(0, Math.min(99.9, ((CODin - codEffTotal) / CODin) * 100)) * 100) / 100,
      nh4n_effluent: Math.round(nh4nEff * 100) / 100,
      nh4n_removal: Math.round(Math.max(0, Math.min(99.9, ((NH4Nin - nh4nEff) / NH4Nin) * 100)) * 100) / 100,
      xbh: Math.round(Xbh * 100) / 100,
      xba: Math.round(Xba * 100) / 100,
      ss: Math.round(MLSS * 100) / 100,
      xs: Math.round(Xs * 100) / 100,
      xf: Math.round(Xf * 100) / 100,
      xi: Math.round(Xi * 100) / 100,
      sno: Math.round(Sno * 100) / 100,
      so: Math.round(So * 100) / 100,
      svi: Math.round(svi * 10) / 10,
      eff_tss: Math.round(effTSS * 10) / 10,
      xbh_young: Math.round(Xbh * 0.3 * 100) / 100,
      xbh_mature: Math.round(Xbh * 0.5 * 100) / 100,
      xbh_old: Math.round(Xbh * 0.2 * 100) / 100,
      xba_young: Math.round(Xba * 0.25 * 100) / 100,
      xba_mature: Math.round(Xba * 0.5 * 100) / 100,
      xba_old: Math.round(Xba * 0.25 * 100) / 100,
      xf_young: Math.round(Xf * 0.4 * 100) / 100,
      xf_mature: Math.round(Xf * 0.4 * 100) / 100,
      xf_old: Math.round(Xf * 0.2 * 100) / 100
    };
  }
}

module.exports = {
  BioreactorModel,
  BioreactorConfig,
  BioreactorState,
  BiomassPool,
  TemperatureModel,
  SettlingModel,
  MonodKinetics
};
