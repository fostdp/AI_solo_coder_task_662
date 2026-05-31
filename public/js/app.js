(function() {
  var sliders = {
    returnRatio: document.getElementById('returnRatio'),
    aerationRate: document.getElementById('aerationRate'),
    influentCOD: document.getElementById('influentCOD'),
    influentNH4N: document.getElementById('influentNH4N'),
    hrt: document.getElementById('hrt'),
    srt: document.getElementById('srt'),
    temperature: document.getElementById('temperature')
  };

  var valDisplays = {
    returnRatio: document.getElementById('returnRatioVal'),
    aerationRate: document.getElementById('aerationRateVal'),
    influentCOD: document.getElementById('influentCODVal'),
    influentNH4N: document.getElementById('influentNH4NVal'),
    hrt: document.getElementById('hrtVal'),
    srt: document.getElementById('srtVal'),
    temperature: document.getElementById('temperatureVal')
  };

  var resultEls = {
    codRemoval: document.getElementById('codRemoval'),
    codEffluent: document.getElementById('codEffluent'),
    nh4nRemoval: document.getElementById('nh4nRemoval'),
    nh4nEffluent: document.getElementById('nh4nEffluent')
  };

  var stateEls = {
    xbh: document.getElementById('stXbh'),
    xba: document.getElementById('stXba'),
    xs: document.getElementById('stXs'),
    so: document.getElementById('stSo'),
    sno: document.getElementById('stSno'),
    ss: document.getElementById('stSS')
  };

  var lastAutoSave = 0;
  var AUTO_SAVE_INTERVAL = 30000;

  function getParams() {
    return {
      return_ratio: parseFloat(sliders.returnRatio.value),
      aeration_rate: parseFloat(sliders.aerationRate.value),
      influent_cod: parseFloat(sliders.influentCOD.value),
      influent_nh4n: parseFloat(sliders.influentNH4N.value),
      hrt: parseFloat(sliders.hrt.value),
      srt: parseFloat(sliders.srt.value),
      temperature: parseFloat(sliders.temperature.value)
    };
  }

  function updateValDisplays() {
    valDisplays.returnRatio.textContent = parseFloat(sliders.returnRatio.value).toFixed(2);
    valDisplays.aerationRate.textContent = parseFloat(sliders.aerationRate.value).toFixed(1);
    valDisplays.influentCOD.textContent = sliders.influentCOD.value;
    valDisplays.influentNH4N.textContent = sliders.influentNH4N.value;
    valDisplays.hrt.textContent = parseFloat(sliders.hrt.value).toFixed(1);
    valDisplays.srt.textContent = sliders.srt.value;
    valDisplays.temperature.textContent = sliders.temperature.value;
  }

  function pushParamsToCanvas() {
    if (window.canvasSetParams) {
      window.canvasSetParams(getParams());
    }
  }

  function updateResultsFromCanvas(state) {
    if (!state) return;

    resultEls.codRemoval.textContent = state.cod_removal ? state.cod_removal.toFixed(1) : '--';
    resultEls.codEffluent.textContent = state.cod_effluent ? state.cod_effluent.toFixed(1) : '--';
    resultEls.nh4nRemoval.textContent = state.nh4n_removal ? state.nh4n_removal.toFixed(1) : '--';
    resultEls.nh4nEffluent.textContent = state.nh4n_effluent ? state.nh4n_effluent.toFixed(1) : '--';

    stateEls.xbh.textContent = state.xbh ? state.xbh.toFixed(0) : '--';
    stateEls.xba.textContent = state.xba ? state.xba.toFixed(0) : '--';
    stateEls.xs.textContent = state.xs ? state.xs.toFixed(0) : '--';
    stateEls.so.textContent = state.so ? state.so.toFixed(2) : '--';
    stateEls.sno.textContent = state.sno ? state.sno.toFixed(1) : '--';
    stateEls.ss.textContent = state.mlss ? state.mlss.toFixed(0) : '--';

    var codCard = resultEls.codRemoval.closest('.result-card');
    var nh4nCard = resultEls.nh4nRemoval.closest('.result-card');
    if (codCard) {
      var codR = state.cod_removal || 0;
      codCard.style.borderColor = codR > 85 ? 'rgba(0,220,100,0.4)' : codR > 60 ? 'rgba(0,180,216,0.25)' : 'rgba(230,57,70,0.3)';
    }
    if (nh4nCard) {
      var nh4R = state.nh4n_removal || 0;
      nh4nCard.style.borderColor = nh4R > 85 ? 'rgba(0,220,100,0.4)' : nh4R > 60 ? 'rgba(46,196,182,0.25)' : 'rgba(230,57,70,0.3)';
    }
  }

  var lastFrameTime = 0;

  window.onCanvasStateUpdate = function(state) {
    updateResultsFromCanvas(state);

    if (window.onDashboardUpdate) window.onDashboardUpdate(state);

    var now = Date.now();
    var dt = now - lastFrameTime;
    lastFrameTime = now;
    if (window.onTrendUpdate) window.onTrendUpdate(state, dt);

    if (now - lastAutoSave > AUTO_SAVE_INTERVAL) {
      lastAutoSave = now;
      autoSaveToServer(state);
    }
  };

  function autoSaveToServer(state) {
    var params = getParams();
    var result = {
      cod_effluent: state.cod_effluent,
      cod_removal: state.cod_removal,
      nh4n_effluent: state.nh4n_effluent,
      nh4n_removal: state.nh4n_removal,
      xbh: state.xbh,
      xba: state.xba,
      ss: state.mlss,
      xs: state.xs,
      sno: state.sno,
      so: state.so
    };
    fetch('/api/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    }).catch(function() {});
  }

  function setupSliders() {
    var keys = Object.keys(sliders);
    for (var i = 0; i < keys.length; i++) {
      sliders[keys[i]].addEventListener('input', function() {
        updateValDisplays();
        pushParamsToCanvas();
      });
    }
  }

  async function loadHistory() {
    try {
      var resp = await fetch('/api/snapshots?limit=20');
      var data = await resp.json();
      if (data.success && data.snapshots) {
        renderHistory(data.snapshots);
      }
    } catch (err) {
      console.error('Load history error:', err);
    }
  }

  function renderHistory(snapshots) {
    var tbody = document.querySelector('#historyTable tbody');
    tbody.innerHTML = '';
    for (var i = 0; i < snapshots.length; i++) {
      var s = snapshots[i];
      var tr = document.createElement('tr');
      var codColor = s.cod_removal > 85 ? 'color:#2ec4b6' : s.cod_removal > 60 ? '' : 'color:#e63946';
      var nh4Color = s.nh4n_removal > 85 ? 'color:#2ec4b6' : s.nh4n_removal > 60 ? '' : 'color:#e63946';
      tr.innerHTML =
        '<td>' + (s.timestamp || '--') + '</td>' +
        '<td>' + (s.return_ratio != null ? s.return_ratio.toFixed(2) : '--') + '</td>' +
        '<td>' + (s.aeration_rate != null ? s.aeration_rate.toFixed(1) : '--') + '</td>' +
        '<td>' + (s.hrt != null ? s.hrt.toFixed(1) : '--') + '</td>' +
        '<td>' + (s.srt != null ? s.srt.toFixed(0) : '--') + '</td>' +
        '<td>' + (s.temperature != null ? s.temperature.toFixed(0) + '°C' : '--') + '</td>' +
        '<td style="' + codColor + '">' + (s.cod_removal != null ? s.cod_removal.toFixed(1) + '%' : '--') + '</td>' +
        '<td style="' + nh4Color + '">' + (s.nh4n_removal != null ? s.nh4n_removal.toFixed(1) + '%' : '--') + '</td>' +
        '<td>' + (s.cod_effluent != null ? s.cod_effluent.toFixed(1) : '--') + '</td>' +
        '<td>' + (s.nh4n_effluent != null ? s.nh4n_effluent.toFixed(1) : '--') + '</td>';
      tbody.appendChild(tr);
    }
  }

  document.getElementById('btnSave').addEventListener('click', async function() {
    var params = getParams();
    try {
      var resp = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });
      var data = await resp.json();
      if (data.success) {
        updateResultsFromCanvas(window.canvasSimState || {});
      }
    } catch (err) {
      console.error('Save error:', err);
    }
    await loadHistory();
    var btn = document.getElementById('btnSave');
    var origText = btn.textContent;
    btn.textContent = '已保存 \u2713';
    btn.style.opacity = '0.7';
    setTimeout(function() {
      btn.textContent = origText;
      btn.style.opacity = '1';
    }, 1500);
  });

  document.getElementById('btnReset').addEventListener('click', function() {
    sliders.returnRatio.value = 0.5;
    sliders.aerationRate.value = 2.0;
    sliders.influentCOD.value = 300;
    sliders.influentNH4N.value = 35;
    sliders.hrt.value = 6;
    sliders.srt.value = 10;
    sliders.temperature.value = 20;
    updateValDisplays();
    pushParamsToCanvas();
  });

  async function init() {
    updateValDisplays();
    setupSliders();
    if (window.initCanvas) window.initCanvas();
    pushParamsToCanvas();
    await loadHistory();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
