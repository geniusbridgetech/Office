// PM2 process file: keeps the API running and restarts it on crash or server reboot.
//   pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
// Settings come from Api/.env (see .env.example).
module.exports = {
  apps: [
    {
      name: "gbt-api",
      script: "index.js",
      cwd: __dirname,
      // One process only: chat presence and live sockets are kept in memory
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "500M",
      env: { NODE_ENV: "production" },
      out_file: "logs/api-out.log",
      error_file: "logs/api-error.log",
      time: true,
    },
  ],
};
