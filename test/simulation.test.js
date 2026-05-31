const assert = require('assert');
const { simulate, simulateTransient, ASM1 } = require('../src/simulation');
const path = require('path');
const fs = require('fs');

let totalAssertions = 0;
let passedAssertions = 0;
let failedAssertions = 0;
const failures = [];

function assertCond(condition, testName, detail) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
    console.log('  ✓ ' + testName);
  } else {
    failedAssertions++;
    failures.push({ test: testName, detail: detail || '条件不满足' });
    console.log('  ✗ ' + testName + ' — ' + (detail || '条件不满足'));
  }
}

function assertEqual(actual, expected, testName) {
  totalAssertions++;
  if (actual === expected) {
    passedAssertions++;
    console.log('  ✓ ' + testName);
  } else {
    failedAssertions++;
    var detail = '期望 ' + expected + ' 实际 ' + actual;
    failures.push({ test: testName, detail: detail });
    console.log('  ✗ ' + testName + ' — ' + detail);
  }
}

function assertApprox(actual, expected, tolerance, testName) {
  totalAssertions++;
  var diff = Math.abs(actual - expected);
  if (diff <= tolerance) {
    passedAssertions++;
    console.log('  ✓ ' + testName);
  } else {
    failedAssertions++;
    var detail = '期望≈' + expected + '±' + tolerance + ' 实际=' + actual + ' 差=' + diff.toFixed(4);
    failures.push({ test: testName, detail: detail });
    console.log('  ✗ ' + testName + ' — ' + detail);
  }
}

function assertGreaterThan(a, b, testName) {
  totalAssertions++;
  if (a > b) {
    passedAssertions++;
    console.log('  ✓ ' + testName + ' (' + a.toFixed(2) + ' > ' + b.toFixed(2) + ')');
  } else {
    failedAssertions++;
    var detail = a.toFixed(2) + ' 未大于 ' + b.toFixed(2);
    failures.push({ test: testName, detail: detail });
    console.log('  ✗ ' + testName + ' — ' + detail);
  }
}

function assertLessThan(a, b, testName) {
  totalAssertions++;
  if (a < b) {
    passedAssertions++;
    console.log('  ✓ ' + testName + ' (' + a.toFixed(2) + ' < ' + b.toFixed(2) + ')');
  } else {
    failedAssertions++;
    var detail = a.toFixed(2) + ' 未小于 ' + b.toFixed(2);
    failures.push({ test: testName, detail: detail });
    console.log('  ✗ ' + testName + ' — ' + detail);
  }
}

function baseParams() {
  return {
    return_ratio: 0.5,
    aeration_rate: 2.0,
    influent_cod: 300,
    influent_nh4n: 35,
    hrt: 6,
    srt: 10,
    temperature: 20
  };
}

function runTransientToSteady(params, steps, dt) {
  var state = {
    xbh: 1500, xba: 150, xs: 300, xf: 100,
    ss_sub: 5, so: 2.0, sno: 5, snh: 2
  };
  for (var i = 0; i < steps; i++) {
    state = simulateTransient(params, state, dt);
  }
  return state;
}

function test1_DO_vs_NH4N_Removal() {
  console.log('\n═══════════════════════════════════════════════════════');
  console.log('测试1: DO从0.5到2mg/L变化时氨氮去除率是否增加');
  console.log('═══════════════════════════════════════════════════════');

  var aerationRates = [0.2, 0.3, 0.5, 0.8, 1.0, 1.5, 2.0, 3.0, 5.0];
  var results = [];

  console.log('\n--- 稳态模拟: 不同曝气量下的DO和氨氮去除率 ---');
  for (var i = 0; i < aerationRates.length; i++) {
    var p = baseParams();
    p.aeration_rate = aerationRates[i];
    var r = simulate(p);
    results.push({ aeration: aerationRates[i], so: r.so, nh4nRemoval: r.nh4n_removal });
    console.log('  曝气量=' + aerationRates[i].toFixed(1) +
      '  DO=' + r.so.toFixed(2) + ' mg/L' +
      '  NH4N去除率=' + r.nh4n_removal.toFixed(2) + '%' +
      '  SVI=' + r.svi.toFixed(1));
  }

  assertCond(results.length > 0, '稳态模拟生成结果集');

  console.log('\n--- 断言: DO随曝气量增加而增加 ---');
  for (var i = 1; i < results.length; i++) {
    assertGreaterThan(
      results[i].so, results[i-1].so,
      'DO: 曝气量' + results[i].aeration + ' > 曝气量' + results[i-1].aeration
    );
  }

  console.log('\n--- 断言: 氨氮去除率随DO增加而增加 ---');
  var monoIncr = true;
  for (var i = 1; i < results.length; i++) {
    assertGreaterThan(
      results[i].nh4nRemoval, results[i-1].nh4nRemoval,
      'NH4N去除率: DO=' + results[i].so.toFixed(2) + ' > DO=' + results[i-1].so.toFixed(2)
    );
  }

  console.log('\n--- 瞬态模拟: 低DO→高DO切换后氨氮去除率回升 ---');
  var lowDOParams = baseParams();
  lowDOParams.aeration_rate = 0.3;
  var lowDOState = runTransientToSteady(lowDOParams, 5000, 0.25);

  var lowDORemoval = Math.max(0, ((35 - lowDOState.snh) / 35) * 100);
  console.log('  低DO稳态: DO=' + lowDOState.so.toFixed(2) +
    ' SNH=' + lowDOState.snh.toFixed(2) +
    ' 去除率=' + lowDORemoval.toFixed(2) + '%');

  var highDOParams = baseParams();
  highDOParams.aeration_rate = 3.0;
  var highDOState = simulateTransient(highDOParams, lowDOState, 0.25);

  var highDORemoval = Math.max(0, ((35 - highDOState.snh) / 35) * 100);
  console.log('  切换高DO后1步: DO=' + highDOState.so.toFixed(2) +
    ' SNH=' + highDOState.snh.toFixed(2) +
    ' 去除率=' + highDORemoval.toFixed(2) + '%');

  assertGreaterThan(highDOState.so, lowDOState.so,
    '瞬态: 切换高曝气后DO应升高');

  var highDOLongState = runTransientToSteady(highDOParams, 5000, 0.25);
  var highDOLongRemoval = Math.max(0, ((35 - highDOLongState.snh) / 35) * 100);
  console.log('  高DO稳态: DO=' + highDOLongState.so.toFixed(2) +
    ' SNH=' + highDOLongState.snh.toFixed(2) +
    ' 去除率=' + highDOLongRemoval.toFixed(2) + '%');

  assertGreaterThan(highDOLongRemoval, lowDORemoval,
    '瞬态: 高DO稳态氨氮去除率 > 低DO稳态氨氮去除率');

  console.log('\n--- 硝化DO开关函数验证 ---');
  var doValues = [0.1, 0.3, 0.5, 1.0, 1.5, 2.0, 3.0, 5.0];
  console.log('  DO(mg/L)  |  DO_switch_nit  |  硝化活性%');
  console.log('  ----------|-----------------|----------');
  for (var i = 0; i < doValues.length; i++) {
    var sw = doValues[i] / (ASM1.KOA_nit + doValues[i]);
    console.log('  ' + doValues[i].toFixed(1) + '       |  ' + sw.toFixed(4) +
      '        |  ' + (sw * 100).toFixed(1) + '%');
  }

  var switch05 = 0.5 / (ASM1.KOA_nit + 0.5);
  var switch20 = 2.0 / (ASM1.KOA_nit + 2.0);
  assertGreaterThan(switch20, switch05,
    'DO开关: DO=2.0时硝化开关(' + (switch20*100).toFixed(1) + '%) > DO=0.5时(' + (switch05*100).toFixed(1) + '%)');
  assertLessThan(switch05, 0.5,
    'DO=0.5时硝化开关应<50%(严重抑制)');
}

function test2_MLSS_Stability_Under_ReturnRatio() {
  console.log('\n═══════════════════════════════════════════════════════');
  console.log('测试2: 回流比从50%到150%变化时MLSS是否稳定');
  console.log('═══════════════════════════════════════════════════════');

  var returnRatios = [0.1, 0.3, 0.5, 0.7, 1.0, 1.2, 1.5, 2.0];
  var results = [];

  console.log('\n--- 稳态模拟: 不同回流比下的MLSS和SVI ---');
  for (var i = 0; i < returnRatios.length; i++) {
    var p = baseParams();
    p.return_ratio = returnRatios[i];
    var r = simulate(p);
    results.push({
      ratio: returnRatios[i],
      mlss: r.ss,
      svi: r.svi,
      xbh: r.xbh,
      xba: r.xba,
      xf: r.xf,
      codRemoval: r.cod_removal,
      nh4nRemoval: r.nh4n_removal
    });
    console.log('  R/Q=' + returnRatios[i].toFixed(2) +
      '  MLSS=' + r.ss.toFixed(0) + ' mg/L' +
      '  SVI=' + r.svi.toFixed(1) +
      '  Xbh=' + r.xbh.toFixed(0) +
      '  COD去除=' + r.cod_removal.toFixed(1) + '%');
  }

  console.log('\n--- 断言: MLSS不为零且为正 ---');
  for (var i = 0; i < results.length; i++) {
    assertGreaterThan(results[i].mlss, 0,
      'R/Q=' + results[i].ratio + ' MLSS=' + results[i].mlss.toFixed(0) + ' > 0');
  }

  console.log('\n--- 断言: MLSS在合理范围内 (500~15000 mg/L) ---');
  for (var i = 0; i < results.length; i++) {
    assertGreaterThan(results[i].mlss, 500,
      'R/Q=' + results[i].ratio + ' MLSS > 500');
    assertLessThan(results[i].mlss, 15000,
      'R/Q=' + results[i].ratio + ' MLSS < 15000');
  }

  console.log('\n--- 断言: COD去除率不因回流比变化而崩溃 (>50%) ---');
  for (var i = 0; i < results.length; i++) {
    assertGreaterThan(results[i].codRemoval, 50,
      'R/Q=' + results[i].ratio + ' COD去除率=' + results[i].codRemoval.toFixed(1) + '% > 50%');
  }

  console.log('\n--- 断言: 氨氮去除率不因回流比变化而崩溃 (>50%) ---');
  for (var i = 0; i < results.length; i++) {
    assertGreaterThan(results[i].nh4nRemoval, 50,
      'R/Q=' + results[i].ratio + ' NH4N去除率=' + results[i].nh4nRemoval.toFixed(1) + '% > 50%');
  }

  console.log('\n--- 瞬态模拟: 回流比从0.5切换到1.5后MLSS稳定性 ---');
  var baseState = runTransientToSteady(baseParams(), 2000, 0.25);
  console.log('  R/Q=0.5稳态: MLSS=' + (baseState.xbh + baseState.xba + baseState.xs + baseState.xf).toFixed(0));

  var highRParams = baseParams();
  highRParams.return_ratio = 1.5;
  var prevState = baseState;
  var mlssHistory = [];
  for (var step = 0; step < 500; step++) {
    prevState = simulateTransient(highRParams, prevState, 0.25);
    if (step % 100 === 0) {
      var mlss = prevState.xbh + prevState.xba + prevState.xs + prevState.xf;
      mlssHistory.push({ step: step, mlss: mlss });
      console.log('  切换R/Q=1.5后 step=' + step + '  MLSS=' + mlss.toFixed(0) +
        '  Xbh=' + prevState.xbh.toFixed(0) + '  Xba=' + prevState.xba.toFixed(0));
    }
  }

  console.log('\n--- 断言: 瞬态MLSS无NaN/Infinity ---');
  for (var i = 0; i < mlssHistory.length; i++) {
    assertCond(isFinite(mlssHistory[i].mlss) && !isNaN(mlssHistory[i].mlss),
      'step=' + mlssHistory[i].step + ' MLSS有限 (' + mlssHistory[i].mlss.toFixed(0) + ')');
  }

  console.log('\n--- 断言: 瞬态MLSS不发散 (>0且<50000) ---');
  for (var i = 0; i < mlssHistory.length; i++) {
    assertGreaterThan(mlssHistory[i].mlss, 0, 'step=' + mlssHistory[i].step + ' MLSS > 0');
    assertLessThan(mlssHistory[i].mlss, 50000, 'step=' + mlssHistory[i].step + ' MLSS < 50000');
  }

  console.log('\n--- 断言: SVI在合理范围 (60~450 mL/g) ---');
  for (var i = 0; i < results.length; i++) {
    assertGreaterThan(results[i].svi, 60,
      'R/Q=' + results[i].ratio + ' SVI=' + results[i].svi.toFixed(1) + ' > 60');
    assertLessThan(results[i].svi, 450,
      'R/Q=' + results[i].ratio + ' SVI=' + results[i].svi.toFixed(1) + ' < 450');
  }
}

async function test3_Snapshot_Contains_SRT() {
  console.log('\n═══════════════════════════════════════════════════════');
  console.log('测试3: 后端水质快照是否已增加污泥龄数值');
  console.log('═══════════════════════════════════════════════════════');

  var http = require('http');

  function apiRequest(method, path, body) {
    return new Promise(function(resolve, reject) {
      var options = {
        hostname: 'localhost',
        port: 3000,
        path: path,
        method: method,
        headers: { 'Content-Type': 'application/json' }
      };
      var req = http.request(options, function(res) {
        var data = '';
        res.on('data', function(chunk) { data += chunk; });
        res.on('end', function() {
          try { resolve(JSON.parse(data)); }
          catch(e) { reject(new Error('JSON解析失败: ' + data.substring(0, 200))); }
        });
      });
      req.on('error', reject);
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  }

  try {
    console.log('\n--- 步骤1: POST保存含特定SRT的快照 ---');
    var testParams = {
      return_ratio: 0.75,
      aeration_rate: 1.5,
      influent_cod: 400,
      influent_nh4n: 40,
      hrt: 8,
      srt: 15,
      temperature: 22
    };
    var postResult = await apiRequest('POST', '/api/simulate', testParams);
    assertCond(postResult.success, 'POST /api/simulate 返回成功');

    console.log('\n--- 步骤2: GET查询最新快照, 检查是否包含污泥龄 ---');
    var latestResult = await apiRequest('GET', '/api/latest', null);
    assertCond(latestResult.success, 'GET /api/latest 返回成功');

    var snap = latestResult.snapshot;
    assertCond(snap !== null, '快照不为null');

    console.log('\n--- 断言: 快照包含srt字段 ---');
    assertCond(snap.hasOwnProperty('srt'), '快照包含srt字段');
    assertEqual(snap.srt, 15, '快照srt值=15 (与提交参数一致)');

    console.log('\n--- 断言: 快照包含hrt字段 ---');
    assertCond(snap.hasOwnProperty('hrt'), '快照包含hrt字段');
    assertEqual(snap.hrt, 8, '快照hrt值=8 (与提交参数一致)');

    console.log('\n--- 断言: 快照包含temperature字段 ---');
    assertCond(snap.hasOwnProperty('temperature'), '快照包含temperature字段');
    assertEqual(snap.temperature, 22, '快照temperature值=22 (与提交参数一致)');

    console.log('\n--- 断言: 快照包含水质指标 ---');
    assertCond(snap.hasOwnProperty('cod_effluent'), '快照包含cod_effluent');
    assertCond(snap.hasOwnProperty('nh4n_effluent'), '快照包含nh4n_effluent');
    assertCond(snap.hasOwnProperty('cod_removal'), '快照包含cod_removal');
    assertCond(snap.hasOwnProperty('nh4n_removal'), '快照包含nh4n_removal');

    console.log('\n--- 断言: 快照包含丝状菌和SVI ---');
    assertCond(snap.hasOwnProperty('xf'), '快照包含xf(丝状菌)');
    assertCond(snap.hasOwnProperty('svi'), '快照包含svi(污泥体积指数)');

    console.log('\n--- 步骤3: GET查询历史快照列表 ---');
    var historyResult = await apiRequest('GET', '/api/snapshots?limit=5', null);
    assertCond(historyResult.success, 'GET /api/snapshots 返回成功');
    assertCond(historyResult.snapshots.length > 0, '历史快照列表不为空');

    var firstSnap = historyResult.snapshots[0];
    console.log('\n--- 断言: 历史快照第1条也包含srt/hrt/temperature ---');
    assertCond(firstSnap.hasOwnProperty('srt'), '历史快照包含srt');
    assertCond(firstSnap.hasOwnProperty('hrt'), '历史快照包含hrt');
    assertCond(firstSnap.hasOwnProperty('temperature'), '历史快照包含temperature');

    console.log('\n--- 断言: 不同SRT快照的srt值可区分 ---');
    var srt7Params = baseParams();
    srt7Params.srt = 7;
    await apiRequest('POST', '/api/simulate', srt7Params);

    var srt20Params = baseParams();
    srt20Params.srt = 20;
    await apiRequest('POST', '/api/simulate', srt20Params);

    var histAfter = await apiRequest('GET', '/api/snapshots?limit=3', null);
    var snaps = histAfter.snapshots;
    var srtValues = snaps.map(function(s) { return s.srt; });
    var uniqueSRTs = new Set(srtValues);
    assertCond(uniqueSRTs.size > 1,
      '历史快照中存在不同的SRT值 (size=' + uniqueSRTs.size + ', values=' + JSON.stringify(Array.from(uniqueSRTs)) + ')');

  } catch(err) {
    failures.push({ test: 'API请求', detail: err.message });
    failedAssertions++;
    totalAssertions++;
    console.log('  ✗ API请求失败: ' + err.message);
  }
}

async function runAll() {
  console.log('╔═══════════════════════════════════════════════════════╗');
  console.log('║  污水处理活性污泥模拟系统 — 测试验证                   ║');
  console.log('╚═══════════════════════════════════════════════════════╝');

  test1_DO_vs_NH4N_Removal();
  test2_MLSS_Stability_Under_ReturnRatio();
  await test3_Snapshot_Contains_SRT();

  console.log('\n╔═══════════════════════════════════════════════════════╗');
  console.log('║  测试汇总                                              ║');
  console.log('╚═══════════════════════════════════════════════════════╝');
  console.log('  总断言数:  ' + totalAssertions);
  console.log('  通过:      ' + passedAssertions + ' (' + (totalAssertions > 0 ? (passedAssertions/totalAssertions*100).toFixed(1) : 0) + '%)');
  console.log('  失败:      ' + failedAssertions);

  if (failures.length > 0) {
    console.log('\n┌───────────────────────────────────────────────────────┐');
    console.log('│  失败用例明细                                          │');
    console.log('└───────────────────────────────────────────────────────┘');
    for (var i = 0; i < failures.length; i++) {
      console.log('  [' + (i+1) + '] ' + failures[i].test);
      console.log('      原因: ' + failures[i].detail);
    }
  } else {
    console.log('\n  ✓ 全部断言通过!');
  }

  process.exit(failures.length > 0 ? 1 : 0);
}

runAll();
