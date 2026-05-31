(function() {
  var chartCanvas = document.getElementById('trendChart');
  if (!chartCanvas) return;
  var ctx = chartCanvas.getContext('2d');
  var dpr = window.devicePixelRatio || 1;

  var trendData = [];
  var MAX_TREND = 50;
  var visibleSeries = {
    cod_removal: true,
    nh4n_removal: true,
    svi: true,
    so: true,
    eff_tss: true
  };

  var seriesConfig = {
    cod_removal: { label: 'COD去除率', unit: '%', color: '#00b4d8', min: 0, max: 100 },
    nh4n_removal: { label: 'NH₄⁺-N去除率', unit: '%', color: '#2ec4b6', min: 0, max: 100 },
    svi: { label: 'SVI', unit: 'mL/g', color: '#f4845f', min: 0, max: 450 },
    so: { label: '溶解氧', unit: 'mg/L', color: '#0077b6', min: 0, max: 6 },
    eff_tss: { label: '出水TSS', unit: 'mg/L', color: '#e63946', min: 0, max: 80 }
  };

  function resizeChart() {
    var rect = chartCanvas.getBoundingClientRect();
    chartCanvas.width = rect.width * dpr;
    chartCanvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    drawChart();
  }

  function addTrendPoint(state) {
    var point = {};
    var keys = Object.keys(seriesConfig);
    for (var i = 0; i < keys.length; i++) {
      point[keys[i]] = state[keys[i]] || 0;
    }
    point.timestamp = Date.now();
    trendData.push(point);
    if (trendData.length > MAX_TREND) trendData.shift();
  }

  function drawChart() {
    var rect = chartCanvas.getBoundingClientRect();
    var w = rect.width, h = rect.height;
    ctx.clearRect(0, 0, w, h);

    var padL = 50, padR = 20, padT = 20, padB = 30;
    var plotW = w - padL - padR, plotH = h - padT - padB;

    ctx.fillStyle = 'rgba(17,29,51,0.6)';
    ctx.fillRect(padL, padT, plotW, plotH);

    ctx.strokeStyle = 'rgba(37,58,94,0.3)';
    ctx.lineWidth = 0.5;
    for (var i = 0; i <= 4; i++) {
      var gy = padT + plotH * i / 4;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(padL + plotW, gy); ctx.stroke();
    }

    var keys = Object.keys(seriesConfig);
    for (var si = 0; si < keys.length; si++) {
      var key = keys[si];
      if (!visibleSeries[key]) continue;
      var cfg = seriesConfig[key];

      ctx.beginPath();
      for (var i = 0; i < trendData.length; i++) {
        var x = padL + (i / Math.max(trendData.length - 1, 1)) * plotW;
        var norm = (trendData[i][key] - cfg.min) / (cfg.max - cfg.min);
        var y = padT + plotH * (1 - Math.max(0, Math.min(1, norm)));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      if (trendData.length > 0) {
        var last = trendData[trendData.length - 1];
        var lx = padL + plotW;
        var ln = (last[key] - cfg.min) / (cfg.max - cfg.min);
        var ly = padT + plotH * (1 - Math.max(0, Math.min(1, ln)));
        ctx.beginPath();
        ctx.arc(lx, ly, 4, 0, Math.PI * 2);
        ctx.fillStyle = cfg.color;
        ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(224,232,240,0.5)';
    ctx.font = '10px "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    for (var i = 0; i <= 4; i++) {
      var gy = padT + plotH * i / 4;
      ctx.fillText((100 - i * 25) + '%', padL - 6, gy + 4);
    }

    ctx.textAlign = 'center';
    if (trendData.length > 1) {
      var first = new Date(trendData[0].timestamp);
      var last_ = new Date(trendData[trendData.length - 1].timestamp);
      ctx.fillText(first.toLocaleTimeString(), padL, h - 6);
      ctx.fillText(last_.toLocaleTimeString(), padL + plotW, h - 6);
    }

    var legX = padL + 10, legY = padT + 8;
    for (var si = 0; si < keys.length; si++) {
      var key = keys[si];
      var cfg = seriesConfig[key];
      ctx.fillStyle = visibleSeries[key] ? cfg.color : 'rgba(138,155,181,0.3)';
      ctx.fillRect(legX, legY, 12, 3);
      ctx.fillStyle = visibleSeries[key] ? 'rgba(224,232,240,0.7)' : 'rgba(138,155,181,0.3)';
      ctx.font = '9px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(cfg.label, legX + 16, legY + 4);
      legX += ctx.measureText(cfg.label).width + 30;
    }
  }

  var trendAccum = 0;
  var TREND_INTERVAL = 2000;

  window.onTrendUpdate = function(state, dt) {
    trendAccum += dt;
    if (trendAccum >= TREND_INTERVAL) {
      trendAccum = 0;
      addTrendPoint(state);
      drawChart();
    }
  };

  window.toggleSeries = function(key) {
    if (visibleSeries[key] !== undefined) {
      visibleSeries[key] = !visibleSeries[key];
      drawChart();
    }
  };

  window.loadHistoryTrend = function() {
    fetch('/api/snapshots?limit=' + MAX_TREND)
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (!data.success || !data.snapshots) return;
        trendData = [];
        for (var i = data.snapshots.length - 1; i >= 0; i--) {
          var s = data.snapshots[i];
          trendData.push({
            cod_removal: s.cod_removal || 0,
            nh4n_removal: s.nh4n_removal || 0,
            svi: s.svi || 0,
            so: s.so || 0,
            eff_tss: s.eff_tss || 0,
            timestamp: new Date(s.timestamp).getTime()
          });
        }
        drawChart();
      })
      .catch(function() {});
  };

  window.addEventListener('resize', resizeChart);
  resizeChart();
  window.loadHistoryTrend();
})();
