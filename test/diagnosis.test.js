const assert = require('assert');
const { diagnose, healthScore } = require('../src/diagnosis');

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

function assertContains(arr, item, testName) {
  totalAssertions++;
  if (arr.indexOf(item) >= 0) {
    passedAssertions++;
    console.log('  ✓ ' + testName);
  } else {
    failedAssertions++;
    var detail = '未包含: ' + item + '，实际: ' + JSON.stringify(arr);
    failures.push({ test: testName, detail: detail });
    console.log('  ✗ ' + testName + ' — ' + detail);
  }
}

function baseResult() {
  return {
    cod_removal: 85,
    nh4n_removal: 95,
    so: 2.5,
    svi: 120,
    xf: 70,
    xbh: 800,
    cod_effluent: 45,
    nh4n_effluent: 1.8,
    eff_tss: 15,
    xbh_old: 160
  };
}

function baseParams() {
  return {
    temperature: 20,
    influent_cod: 300,
    influent_nh4n: 35,
    srt: 10
  };
}

console.log('\n═══════════════════════════════════════════════════════');
console.log('诊断模块测试');
console.log('═══════════════════════════════════════════════════════');

console.log('\n--- 测试1: 正常运行状态 - 无警报 ---');
{
  const diag = diagnose(baseResult(), baseParams());
  assertEqual(diag.alerts.length, 0, '正常状态下无警报');
  assertEqual(diag.suggestions.length, 0, '正常状态下无操作建议');
}

console.log('\n--- 测试2: 硝化抑制警报 ---');
{
  const result = baseResult();
  result.nh4n_removal = 70;
  result.so = 1.2;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'NITRIFICATION_INHIBITION'),
    '硝化抑制警报被触发');
  assertCond(diag.suggestions.some(s => s.target === 'aeration_rate'),
    '建议提高曝气量');
}

console.log('\n--- 测试3: 污泥膨胀警报 (SVI>300) ---');
{
  const result = baseResult();
  result.svi = 320;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'SLUDGE_BULKING' && a.level === 'critical'),
    '严重污泥膨胀警报被触发 (SVI>300)');
  const alert = diag.alerts.find(a => a.code === 'SLUDGE_BULKING');
  assertEqual(alert.level, 'critical', 'SVI>300时级别为critical');
}

console.log('\n--- 测试4: 污泥膨胀预警 (SVI>200) ---');
{
  const result = baseResult();
  result.svi = 240;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'SLUDGE_BULKING' && a.level === 'warning'),
    '污泥膨胀预警被触发 (SVI>200)');
}

console.log('\n--- 测试5: 丝状菌优势警报 ---');
{
  const result = baseResult();
  result.xf = 150;
  result.xbh = 800;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'FILAMENTOUS_DOMINANCE'),
    '丝状菌优势警报被触发 (xf/xbh>0.15)');
  const alert = diag.alerts.find(a => a.code === 'FILAMENTOUS_DOMINANCE');
  assertGreaterThan(alert.value, 0.15, '丝状菌比值大于阈值');
}

console.log('\n--- 测试6: COD超标警报 ---');
{
  const result = baseResult();
  result.cod_effluent = 120;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'COD_EXCEEDANCE'),
    'COD超标警报被触发');
}

console.log('\n--- 测试7: 氨氮严重超标警报 (NH4N>15) ---');
{
  const result = baseResult();
  result.nh4n_effluent = 18;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'NH4N_EXCEEDANCE' && a.level === 'critical'),
    '氨氮严重超标警报被触发 (>15mg/L)');
}

console.log('\n--- 测试8: 氨氮超标警报 (NH4N>8) ---');
{
  const result = baseResult();
  result.nh4n_effluent = 10;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'NH4N_EXCEEDANCE' && a.level === 'warning'),
    '氨氮超标警报被触发 (>8mg/L)');
}

console.log('\n--- 测试9: 出水悬浮物严重超标 ---');
{
  const result = baseResult();
  result.eff_tss = 60;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'HIGH_EFFLUENT_TSS' && a.level === 'critical'),
    '出水悬浮物严重超标警报被触发 (>50mg/L)');
}

console.log('\n--- 测试10: 溶解氧严重不足 ---');
{
  const result = baseResult();
  result.so = 0.5;
  const diag = diagnose(result, baseParams());
  assertCond(diag.alerts.some(a => a.code === 'DO_DEFICIENCY'),
    '溶解氧严重不足警报被触发');
  const alert = diag.alerts.find(a => a.code === 'DO_DEFICIENCY');
  assertEqual(alert.level, 'critical', 'DO不足级别为critical');
}

console.log('\n--- 测试11: 低温抑制 ---');
{
  const params = baseParams();
  params.temperature = 8;
  const result = baseResult();
  result.nh4n_removal = 80;
  const diag = diagnose(result, params);
  assertCond(diag.alerts.some(a => a.code === 'LOW_TEMP_INHIBITION'),
    '低温抑制警报被触发');
  const alert = diag.alerts.find(a => a.code === 'LOW_TEMP_INHIBITION');
  assertEqual(alert.level, 'info', '低温抑制级别为info');
}

console.log('\n--- 测试12: 污泥老化警报 ---');
{
  const params = baseParams();
  params.srt = 25;
  const result = baseResult();
  result.xbh = 800;
  result.xbh_old = 300;
  const diag = diagnose(result, params);
  assertCond(diag.alerts.some(a => a.code === 'SLUDGE_AGING'),
    '污泥老化警报被触发 (SRT>20 且 老化菌比例>0.35)');
}

console.log('\n--- 测试13: 高负荷预警 ---');
{
  const params = baseParams();
  params.influent_cod = 550;
  const diag = diagnose(baseResult(), params);
  assertCond(diag.alerts.some(a => a.code === 'HIGH_LOAD_WARNING'),
    '高负荷预警被触发');
}

console.log('\n--- 测试14: 健康评分 ---');
{
  const score1 = healthScore({ cod_removal: 90, nh4n_removal: 95, svi: 100, eff_tss: 10 });
  assertGreaterThan(score1, 80, '优秀工况健康评分>80');

  const score2 = healthScore({ cod_removal: 75, nh4n_removal: 80, svi: 180, eff_tss: 25 });
  assertGreaterThan(score2, 50, '良好工况健康评分>50');
  assertLessThan(score2, 80, '良好工况健康评分<80');

  const score3 = healthScore({ cod_removal: 55, nh4n_removal: 55, svi: 280, eff_tss: 45 });
  assertLessThan(score3, 50, '较差工况健康评分<50');
}

console.log('\n--- 测试15: 警报级别排序 ---');
{
  const result = baseResult();
  result.nh4n_effluent = 18;
  result.so = 0.5;
  result.svi = 240;
  const diag = diagnose(result, baseParams());
  const codes = diag.alerts.map(a => a.code);
  assertCond(codes.indexOf('DO_DEFICIENCY') >= 0, '包含DO不足警报');
  assertCond(codes.indexOf('NH4N_EXCEEDANCE') >= 0, '包含氨氮超标警报');
  assertCond(codes.indexOf('SLUDGE_BULKING') >= 0, '包含污泥膨胀警报');
}

console.log('\n--- 测试16: 操作建议优先级 ---');
{
  const result = baseResult();
  result.nh4n_removal = 70;
  result.so = 0.8;
  result.svi = 320;
  result.nh4n_effluent = 18;
  const diag = diagnose(result, baseParams());
  const priorities = diag.suggestions.map(s => s.priority);
  assertContains(priorities, 'high', '存在高优先级建议');
  assertGreaterThan(diag.suggestions.length, 1, '多条操作建议');
}

console.log('\n--- 测试17: API集成测试 ---');
{
  const http = require('http');

  function apiRequest(method, path, body) {
    return new Promise(function(resolve, reject) {
      const options = {
        hostname: 'localhost',
        port: 3004,
        path: path,
        method: method,
        headers: { 'Content-Type': 'application/json' }
      };
      const req = http.request(options, function(res) {
        let data = '';
        res.on('data', function(chunk) { data += chunk; });
        res.on('end', function() {
          try { resolve(JSON.parse(data)); }
          catch(e) { reject(new Error('JSON解析失败')); }
        });
      });
      req.on('error', reject);
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  }

  (async function() {
    try {
      console.log('\n  --- /api/health 健康检查 ---');
      const health = await apiRequest('GET', '/api/health', null);
      assertEqual(health.status, 'ok', '健康检查返回ok');
      assertCond(health.pid !== undefined, '包含进程ID');
      assertCond(health.port !== undefined, '包含端口号');
      assertCond(health.instanceId !== undefined, '包含实例ID');
      assertCond(health.uptime !== undefined, '包含运行时间');

      console.log('\n  --- /api/simulate 返回诊断结果 ---');
      const params = {
        return_ratio: 0.5,
        aeration_rate: 0.3,
        influent_cod: 300,
        influent_nh4n: 35,
        hrt: 6,
        srt: 10,
        temperature: 20
      };
      const sim = await apiRequest('POST', '/api/simulate', params);
      assertCond(sim.diagnosis !== undefined, '响应包含diagnosis');
      assertCond(sim.healthScore !== undefined, '响应包含healthScore');

      console.log('\n  --- /api/diagnose 诊断接口 ---');
      const result = {
        nh4n_removal: 70,
        so: 1.0,
        svi: 250,
        cod_effluent: 110,
        nh4n_effluent: 10
      };
      const diag = await apiRequest('POST', '/api/diagnose', { result: result, params: params });
      assertCond(diag.success, '诊断接口返回成功');
      assertCond(diag.diagnosis.alerts.length > 0, '返回多条警报');
      assertCond(diag.diagnosis.suggestions.length > 0, '返回操作建议');

    } catch(err) {
      assertCond(false, 'API测试失败', err.message);
    }
  })();
}

console.log('\n╔═══════════════════════════════════════════════════════╗');
console.log('║  诊断模块测试汇总                                      ║');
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
  process.exit(1);
} else {
  console.log('\n  ✓ 全部断言通过!');
  process.exit(0);
}
