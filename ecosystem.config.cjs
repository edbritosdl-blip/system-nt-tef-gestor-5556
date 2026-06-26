module.exports = {
  apps: [{
    name: "web-app",
    script: "src/server.ts",
    interpreter: "bun",
    cwd: "/home/user/gestor-estoque-nt-tef/packages/web",
    env_file: "/home/user/gestor-estoque-nt-tef/packages/web/.env",
    env: {
      PORT: "4200",
    }
  }]
};
