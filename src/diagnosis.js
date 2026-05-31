function diagnose(result, params) {
  const alerts = [];
  const suggestions = [];

  const nh4nRemoval = result.nh4n_removal || 0;
  const so = result.so || 0;
  const svi = result.svi || 0;
  const xf = result.xf || 0;
  const xbh = result.xbh || 1;
  const codEffluent = result.cod_effluent || 0;
  const nh4nEffluent = result.nh4n_effluent || 0;
  const effTss = result.eff_tss || 0;
  const xbhOld = result.xbh_old || 0;
  const temperature = params.temperature || 20;
  const influentCod = params.influent_cod || 300;
  const influentNh4n = params.influent_nh4n || 35;
  const srt = params.srt || 10;

  if (nh4nRemoval < 80 && so < 2.0) {
    alerts.push({
      level: 'critical',
      code: 'NITRIFICATION_INHIBITION',
      message: '硝化抑制：氨氮去除率低于80%且溶解氧不足',
      metric: 'nh4n_removal',
      value: nh4nRemoval,
      threshold: 80
    });
    suggestions.push({
      priority: 'high',
      action: '提高曝气量',
      target: 'aeration_rate',
      description: '当前硝化受到抑制，需增加曝气量0.5-1.0以恢复硝化活性',
      expectedEffect: '提高溶解氧浓度，恢复硝化菌活性，氨氮去除率回升至80%以上'
    });
  }

  if (svi > 300) {
    alerts.push({
      level: 'critical',
      code: 'SLUDGE_BULKING',
      message: '污泥膨胀严重：SVI超过300 mL/g',
      metric: 'svi',
      value: svi,
      threshold: 300
    });
    suggestions.push({
      priority: 'high',
      action: '加强曝气并投加选择器',
      target: 'aeration_rate',
      description: 'SVI严重超标，污泥沉降性能极差，需增加曝气量并考虑投加化学选择器',
      expectedEffect: '改善污泥沉降性能，SVI逐步下降至200以下'
    });
  } else if (svi > 200) {
    alerts.push({
      level: 'warning',
      code: 'SLUDGE_BULKING',
      message: '污泥膨胀预警：SVI超过200 mL/g',
      metric: 'svi',
      value: svi,
      threshold: 200
    });
    suggestions.push({
      priority: 'medium',
      action: '增加曝气量',
      target: 'aeration_rate',
      description: 'SVI偏高，污泥有膨胀趋势，建议适当增加曝气量',
      expectedEffect: '抑制丝状菌过度繁殖，SVI回落至150以下'
    });
  }

  const xfXbhRatio = xf / (xbh + 0.001);
  if (xfXbhRatio > 0.15) {
    alerts.push({
      level: 'warning',
      code: 'FILAMENTOUS_DOMINANCE',
      message: '丝状菌优势：丝状菌与异养菌比值超过0.15',
      metric: 'xf/xbh',
      value: xfXbhRatio,
      threshold: 0.15
    });
    suggestions.push({
      priority: 'medium',
      action: '提高溶解氧并降低食微比',
      target: 'so',
      description: '丝状菌占优势，需提高DO浓度并降低F/M比以恢复菌胶团优势',
      expectedEffect: '菌胶团竞争力增强，丝状菌占比回落至0.15以下'
    });
  }

  if (codEffluent > 100) {
    alerts.push({
      level: 'warning',
      code: 'COD_EXCEEDANCE',
      message: 'COD超标：出水COD超过100 mg/L',
      metric: 'cod_effluent',
      value: codEffluent,
      threshold: 100
    });
    suggestions.push({
      priority: 'medium',
      action: '提高污泥龄或水力停留时间',
      target: 'srt',
      description: '出水COD超标，建议延长SRT或HRT以增强有机物降解',
      expectedEffect: '有机物降解更充分，出水COD降至100 mg/L以下'
    });
  }

  if (nh4nEffluent > 15) {
    alerts.push({
      level: 'critical',
      code: 'NH4N_EXCEEDANCE',
      message: '氨氮严重超标：出水氨氮超过15 mg/L',
      metric: 'nh4n_effluent',
      value: nh4nEffluent,
      threshold: 15
    });
    suggestions.push({
      priority: 'high',
      action: '提高曝气量并检查污泥龄',
      target: 'aeration_rate',
      description: '氨氮严重超标，需紧急增加曝气量并确认SRT满足硝化菌生长需求',
      expectedEffect: '硝化效果改善，出水氨氮降至8 mg/L以下'
    });
  } else if (nh4nEffluent > 8) {
    alerts.push({
      level: 'warning',
      code: 'NH4N_EXCEEDANCE',
      message: '氨氮超标：出水氨氮超过8 mg/L',
      metric: 'nh4n_effluent',
      value: nh4nEffluent,
      threshold: 8
    });
    suggestions.push({
      priority: 'medium',
      action: '提高曝气量并检查污泥龄',
      target: 'aeration_rate',
      description: '出水氨氮偏高，建议增加曝气量并检查SRT是否充足',
      expectedEffect: '硝化能力增强，出水氨氮降至8 mg/L以下'
    });
  }

  if (effTss > 50) {
    alerts.push({
      level: 'critical',
      code: 'HIGH_EFFLUENT_TSS',
      message: '出水悬浮物严重超标：超过50 mg/L',
      metric: 'eff_tss',
      value: effTss,
      threshold: 50
    });
    suggestions.push({
      priority: 'high',
      action: '检查沉降性能并降低SVI',
      target: 'svi',
      description: '出水悬浮物严重超标，需检查二沉池沉降性能，采取措施降低SVI',
      expectedEffect: '改善沉降效果，出水悬浮物降至30 mg/L以下'
    });
  } else if (effTss > 30) {
    alerts.push({
      level: 'warning',
      code: 'HIGH_EFFLUENT_TSS',
      message: '出水悬浮物偏高：超过30 mg/L',
      metric: 'eff_tss',
      value: effTss,
      threshold: 30
    });
    suggestions.push({
      priority: 'medium',
      action: '检查沉降性能并降低SVI',
      target: 'svi',
      description: '出水悬浮物偏高，建议检查二沉池运行状况，降低SVI',
      expectedEffect: '沉降效果改善，出水悬浮物降至30 mg/L以下'
    });
  }

  if (temperature < 10 && nh4nRemoval < 85) {
    alerts.push({
      level: 'info',
      code: 'LOW_TEMP_INHIBITION',
      message: '低温抑制：水温低于10°C且硝化效率下降',
      metric: 'temperature',
      value: temperature,
      threshold: 10
    });
    suggestions.push({
      priority: 'low',
      action: '提高污泥龄或考虑加热措施',
      target: 'srt',
      description: '低温导致硝化菌活性降低，建议延长SRT或考虑进水加热',
      expectedEffect: '补偿低温影响，维持硝化效率在85%以上'
    });
  }

  if (influentCod > 500 || influentNh4n > 50) {
    alerts.push({
      level: 'info',
      code: 'HIGH_LOAD_WARNING',
      message: '高负荷预警：进水浓度偏高',
      metric: influentCod > 500 ? 'influent_cod' : 'influent_nh4n',
      value: influentCod > 500 ? influentCod : influentNh4n,
      threshold: influentCod > 500 ? 500 : 50
    });
    suggestions.push({
      priority: 'low',
      action: '考虑采用分段进水',
      target: 'hrt',
      description: '进水负荷偏高，建议采用分段进水方式均匀分配负荷',
      expectedEffect: '降低冲击负荷，维持系统稳定运行'
    });
  }

  const xbhOldRatio = xbhOld / (xbh + 0.001);
  if (srt > 20 && xbhOldRatio > 0.35) {
    alerts.push({
      level: 'warning',
      code: 'SLUDGE_AGING',
      message: '污泥老化：SRT过高且老化菌比例偏大',
      metric: 'xbh_old/xbh',
      value: xbhOldRatio,
      threshold: 0.35
    });
    suggestions.push({
      priority: 'medium',
      action: '降低污泥龄并加大排泥量',
      target: 'srt',
      description: '污泥老化严重，需缩短SRT并增加排泥量以促进污泥更新',
      expectedEffect: '污泥活性恢复，老化菌比例降至0.35以下'
    });
  }

  if (so < 1.0) {
    alerts.push({
      level: 'critical',
      code: 'DO_DEFICIENCY',
      message: '溶解氧严重不足：DO低于1.0 mg/L',
      metric: 'so',
      value: so,
      threshold: 1.0
    });
    suggestions.push({
      priority: 'high',
      action: '紧急提高曝气量',
      target: 'aeration_rate',
      description: '溶解氧严重不足，需紧急增加曝气量以避免系统崩溃',
      expectedEffect: '溶解氧恢复至2.0 mg/L以上，保障微生物正常代谢'
    });
  }

  return { alerts, suggestions };
}

function healthScore(result) {
  let score = 0;

  const codRemoval = result.cod_removal || 0;
  const nh4nRemoval = result.nh4n_removal || 0;
  const svi = result.svi || 0;
  const effTss = result.eff_tss || 0;

  if (codRemoval > 85) {
    score += 30;
  } else if (codRemoval > 70) {
    score += 20;
  } else if (codRemoval > 50) {
    score += 10;
  }

  if (nh4nRemoval > 90) {
    score += 30;
  } else if (nh4nRemoval > 75) {
    score += 20;
  } else if (nh4nRemoval > 50) {
    score += 10;
  }

  if (svi < 150) {
    score += 20;
  } else if (svi < 250) {
    score += 10;
  }

  if (effTss < 20) {
    score += 20;
  } else if (effTss < 40) {
    score += 10;
  }

  return score;
}

module.exports = { diagnose, healthScore };
