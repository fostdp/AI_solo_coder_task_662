const { BioreactorModel, BioreactorConfig } = require('./bioreactor');

const ASM1_COMPAT = {
  YA: 0.24, YH: 0.67, fP: 0.08, iXB: 0.086, iXP: 0.06,
  muH: 3.0, KS: 20.0, KOH: 0.2, bH: 0.62,
  muA: 0.8, KNH: 1.0, KOA: 1.0, bA: 0.04,
  ka: 0.08, kh: 1.5, KX: 0.03,
  muF: 1.2, KS_F: 5.0, KOH_F: 0.05, bF: 0.3, YF: 0.5,
  KOA_nit: 1.2
};

var _model = new BioreactorModel();

function simulate(params) {
  return _model.simulateSteady(params);
}

function simulateTransient(params, currentState, dtHours) {
  _model.setState(currentState);
  return _model.step(params, dtHours);
}

function createModel() {
  return new BioreactorModel();
}

module.exports = { simulate, simulateTransient, ASM1: ASM1_COMPAT, createModel, BioreactorModel, BioreactorConfig };
