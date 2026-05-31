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
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch(e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

(async function() {
  console.log('\n═══════════════════════════════════════════════════════');
  console.log('API集成测试');
  console.log('═══════════════════════════════════════════════════════');

  let passed = 0;
  let failed = 0;

  function check(name, condition, detail) {
    if (condition) {
      passed++;
      console.log('  ✓ ' + name);
    } else {
      failed++;
      console.log('  ✗ ' + name + ' — ' + (detail || '失败'));
    }
  }

  try {
    console.log('\n--- /api/health 健康检查 ---');
    const health = await apiRequest('GET', '/api/health', null);
    check('HTTP状态码200', health.status === 200);
    check('status=ok', health.body.status === 'ok');
    check('包含pid', health.body.pid !== undefined);
    check('包含port', health.body.port == 3004);
    check('包含instanceId', health.body.instanceId !== undefined);
    check('包含uptime', health.body.uptime > 0);
    check('包含timestamp', health.body.timestamp !== undefined);

    console.log('\n--- /api/simulate 稳态模拟 ---');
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
    check('HTTP状态码200', sim.status === 200);
    check('返回success=true', sim.body.success === true);
    check('返回result', sim.body.result !== undefined);
    check('返回diagnosis', sim.body.diagnosis !== undefined);
    check('返回healthScore', sim.body.healthScore !== undefined);
    check('cod_removal>80%', sim.body.result.cod_removal > 80);
    check('nh4n_removal>90%', sim.body.result.nh4n_removal > 90);
    check('healthScore>80', sim.body.healthScore > 80);

    console.log('\n--- /api/simulate 异常工况 (高负荷+低温) ---');
    const badParams = {
      return_ratio: 0.5,
      aeration_rate: 0.1,
      influent_cod: 800,
      influent_nh4n: 80,
      hrt: 3,
      srt: 5,
      temperature: 8
    };
    const badSim = await apiRequest('POST', '/api/simulate', badParams);
    check('HTTP状态码200', badSim.status === 200);
    check('高负荷进水', badParams.influent_cod > 500);
    check('有诊断结果', badSim.body.diagnosis !== undefined);
    check('存在建议或警报', badSim.body.diagnosis.alerts.length > 0 || badSim.body.diagnosis.suggestions.length > 0);

    console.log('\n--- /api/diagnose 独立诊断接口 ---');
    const diagResult = {
      nh4n_removal: 65,
      so: 0.8,
      svi: 320,
      cod_effluent: 120,
      nh4n_effluent: 18,
      eff_tss: 55,
      xf: 150,
      xbh: 800,
      xbh_old: 300,
      cod_removal: 70
    };
    const diagResp = await apiRequest('POST', '/api/diagnose', { result: diagResult, params: badParams });
    check('HTTP状态码200', diagResp.status === 200);
    check('返回success=true', diagResp.body.success === true);
    check('返回diagnosis', diagResp.body.diagnosis !== undefined);
    check('多条警报', diagResp.body.diagnosis.alerts.length >= 3);
    check('多条建议', diagResp.body.diagnosis.suggestions.length >= 3);
    check('包含硝化抑制警报', diagResp.body.diagnosis.alerts.some(a => a.code === 'NITRIFICATION_INHIBITION'));
    check('包含污泥膨胀警报', diagResp.body.diagnosis.alerts.some(a => a.code === 'SLUDGE_BULKING'));
    check('包含DO不足警报', diagResp.body.diagnosis.alerts.some(a => a.code === 'DO_DEFICIENCY'));
    check('高优先级建议', diagResp.body.diagnosis.suggestions.some(s => s.priority === 'high'));

    console.log('\n--- /api/snapshots 历史快照 ---');
    const snaps = await apiRequest('GET', '/api/snapshots', null);
    check('HTTP状态码200', snaps.status === 200);
    check('返回success=true', snaps.body.success === true);
    check('返回数组', Array.isArray(snaps.body.snapshots));
    if (snaps.body.snapshots.length > 0) {
      const s = snaps.body.snapshots[0];
      check('快照包含srt', s.srt !== undefined);
      check('快照包含hrt', s.hrt !== undefined);
      check('快照包含temperature', s.temperature !== undefined);
      check('快照包含cod_removal', s.cod_removal !== undefined);
      check('快照包含nh4n_removal', s.nh4n_removal !== undefined);
      check('快照包含svi', s.svi !== undefined);
      check('快照包含xf', s.xf !== undefined);
    }

    console.log('\n═══════════════════════════════════════════════════════');
    console.log('测试汇总: 通过 ' + passed + ' / ' + (passed + failed));
    if (failed > 0) {
      console.log('失败: ' + failed + ' 项');
      process.exit(1);
    } else {
      console.log('✓ 全部API测试通过!');
      process.exit(0);
    }

  } catch(err) {
    console.log('测试异常:', err.message);
    process.exit(1);
  }
})();
