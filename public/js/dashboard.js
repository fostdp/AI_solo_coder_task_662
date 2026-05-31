(function() {
  var healthHistory = [];
  var MAX_HEALTH_HISTORY = 60;
  var alertContainer = document.getElementById('alertContainer');
  var healthGaugeEl = document.getElementById('healthGauge');
  var healthScoreEl = document.getElementById('healthScoreVal');
  var healthLabelEl = document.getElementById('healthLabel');
  var dashboardMetrics = document.getElementById('dashboardMetrics');
  var suggestionList = document.getElementById('suggestionList');

  var metricDefs = [
    { key: 'cod_removal', label: 'COD去除率', unit: '%', max: 100, color: '#00b4d8', good: 85 },
    { key: 'nh4n_removal', label: 'NH₄⁺-N去除率', unit: '%', max: 100, color: '#2ec4b6', good: 90 },
    { key: 'so', label: '溶解氧', unit: 'mg/L', max: 6, color: '#0077b6', good: 2.0 },
    { key: 'svi', label: 'SVI', unit: 'mL/g', max: 450, color: '#f4845f', good: 150, invert: true },
    { key: 'eff_tss', label: '出水TSS', unit: 'mg/L', max: 80, color: '#e63946', good: 20, invert: true },
    { key: 'mlss', label: 'MLSS', unit: 'mg/L', max: 8000, color: '#f0c808', good: 2000 }
  ];

  function initDashboard() {
    if (!dashboardMetrics) return;
    dashboardMetrics.innerHTML = '';
    for (var i = 0; i < metricDefs.length; i++) {
      var m = metricDefs[i];
      var card = document.createElement('div');
      card.className = 'metric-card';
      card.id = 'metric_' + m.key;
      card.innerHTML =
        '<div class="metric-label">' + m.label + '</div>' +
        '<div class="metric-value">--</div>' +
        '<div class="metric-unit">' + m.unit + '</div>' +
        '<div class="metric-bar"><div class="metric-bar-fill" style="background:' + m.color + '"></div></div>';
      dashboardMetrics.appendChild(card);
    }
  }

  function updateMetrics(state) {
    for (var i = 0; i < metricDefs.length; i++) {
      var m = metricDefs[i];
      var card = document.getElementById('metric_' + m.key);
      if (!card) continue;
      var val = state[m.key];
      if (val === undefined || val === null) continue;
      var valEl = card.querySelector('.metric-value');
      var barEl = card.querySelector('.metric-bar-fill');
      valEl.textContent = m.max >= 100 ? val.toFixed(0) : val.toFixed(1);
      var pct = Math.min(val / m.max * 100, 100);
      if (m.invert) pct = Math.max(0, 100 - (val / m.max * 100));
      barEl.style.width = pct + '%';
      var isGood = m.invert ? val <= m.good : val >= m.good;
      card.style.borderLeftColor = isGood ? m.color : '#e63946';
    }
  }

  function updateHealthGauge(score) {
    if (!healthGaugeEl) return;
    healthHistory.push(score);
    if (healthHistory.length > MAX_HEALTH_HISTORY) healthHistory.shift();

    var deg = (score / 100) * 270 - 135;
    healthGaugeEl.style.setProperty('--needle-deg', deg + 'deg');
    if (healthScoreEl) healthScoreEl.textContent = score;
    if (healthLabelEl) {
      if (score >= 80) healthLabelEl.textContent = '优秀';
      else if (score >= 60) healthLabelEl.textContent = '良好';
      else if (score >= 40) healthLabelEl.textContent = '一般';
      else if (score >= 20) healthLabelEl.textContent = '较差';
      else healthLabelEl.textContent = '危险';
    }

    healthGaugeEl.className = 'health-gauge ' +
      (score >= 80 ? 'health-excellent' : score >= 60 ? 'health-good' :
       score >= 40 ? 'health-fair' : score >= 20 ? 'health-poor' : 'health-danger');
  }

  function updateAlerts(alerts) {
    if (!alertContainer) return;
    alertContainer.innerHTML = '';
    var sorted = alerts.slice().sort(function(a, b) {
      var order = { critical: 0, warning: 1, info: 2 };
      return (order[a.level] || 2) - (order[b.level] || 2);
    });
    for (var i = 0; i < sorted.length && i < 6; i++) {
      var a = sorted[i];
      var div = document.createElement('div');
      div.className = 'alert-item alert-' + a.level;
      div.innerHTML =
        '<span class="alert-icon">' +
        (a.level === 'critical' ? '🔴' : a.level === 'warning' ? '🟡' : '🔵') +
        '</span>' +
        '<span class="alert-msg">' + a.message + '</span>' +
        '<span class="alert-val">' + (a.metric ? a.metric + '=' + (typeof a.value === 'number' ? a.value.toFixed(1) : a.value) : '') + '</span>';
      alertContainer.appendChild(div);
    }
  }

  function updateSuggestions(suggestions) {
    if (!suggestionList) return;
    suggestionList.innerHTML = '';
    var sorted = suggestions.slice().sort(function(a, b) {
      var order = { high: 0, medium: 1, low: 2 };
      return (order[a.priority] || 2) - (order[b.priority] || 2);
    });
    for (var i = 0; i < sorted.length && i < 5; i++) {
      var s = sorted[i];
      var li = document.createElement('li');
      li.className = 'suggestion-item priority-' + s.priority;
      li.innerHTML =
        '<div class="suggestion-header">' +
        '<span class="suggestion-action">' + s.action + '</span>' +
        '<span class="suggestion-target">[' + s.target + ']</span>' +
        '</div>' +
        '<div class="suggestion-desc">' + s.description + '</div>' +
        '<div class="suggestion-effect">预期效果: ' + s.expectedEffect + '</div>';
      suggestionList.appendChild(li);
    }
  }

  var lastDiagTime = 0;
  var DIAG_INTERVAL = 5000;

  window.onDashboardUpdate = function(state) {
    updateMetrics(state);
    var now = Date.now();
    if (now - lastDiagTime > DIAG_INTERVAL) {
      lastDiagTime = now;
      fetchDiagnosis(state);
    }
  };

  function fetchDiagnosis(state) {
    var params = {};
    if (window.canvasSetParams) {
      var sliders = ['return_ratio', 'aeration_rate', 'influent_cod', 'influent_nh4n', 'hrt', 'srt', 'temperature'];
      var sliderIds = ['returnRatio', 'aerationRate', 'influentCOD', 'influentNH4N', 'hrt', 'srt', 'temperature'];
      for (var i = 0; i < sliders.length; i++) {
        var el = document.getElementById(sliderIds[i]);
        if (el) params[sliders[i]] = parseFloat(el.value);
      }
    }
    fetch('/api/diagnose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ result: state, params: params })
    })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (data.success) {
        if (data.healthScore !== undefined) updateHealthGauge(data.healthScore);
        if (data.diagnosis) {
          updateAlerts(data.diagnosis.alerts || []);
          updateSuggestions(data.diagnosis.suggestions || []);
        }
      }
    })
    .catch(function() {});
  }

  initDashboard();
})();
