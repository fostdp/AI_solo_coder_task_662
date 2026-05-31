const cluster = require('cluster');
const os = require('os');
const path = require('path');

const DEFAULT_PORTS = ['3001', '3002', '3003'];

function getPorts() {
  if (process.env.PORTS) {
    return process.env.PORTS.split(',').map(p => p.trim());
  }
  const numCpus = os.cpus().length;
  return DEFAULT_PORTS.slice(0, Math.min(numCpus, DEFAULT_PORTS.length));
}

if (cluster.isMaster) {
  const ports = getPorts();
  const workers = {};

  console.log(`主进程 PID:${process.pid} 启动，将派生 ${ports.length} 个工作进程`);

  ports.forEach(port => {
    const worker = cluster.fork({ PORT: port });
    workers[worker.process.pid] = { worker, port };
    console.log(`工作进程 PID:${worker.process.pid} 端口:${port} 已启动`);
  });

  cluster.on('exit', (worker, code, signal) => {
    const pid = worker.process.pid;
    const info = workers[pid];
    delete workers[pid];
    console.log(`工作进程 PID:${pid} 已退出 代码:${code} 信号:${signal}`);

    setTimeout(() => {
      const newWorker = cluster.fork({ PORT: info.port });
      workers[newWorker.process.pid] = { worker: newWorker, port: info.port };
      console.log(`工作进程 PID:${newWorker.process.pid} 端口:${info.port} 已重启`);
    }, 5000);
  });

  function shutdown() {
    console.log('主进程收到终止信号，正在关闭所有工作进程');
    Object.values(workers).forEach(({ worker }) => {
      worker.kill();
    });
    setTimeout(() => {
      process.exit(0);
    }, 5000);
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} else {
  require('./server');
}
