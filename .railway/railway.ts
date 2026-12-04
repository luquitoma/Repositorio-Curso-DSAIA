import { database, defineRailway, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const MySQL = database("MySQL", "mysql", {
    image: "mysql:8",
    output: "MYSQL_URL",
    defaultMountPath: "/var/lib/mysql",
    region: "iad",
  });
  MySQL.deploy = { multiRegionConfig: { iad: { numReplicas: 1 } }, startCommand: "docker-entrypoint.sh mysqld --innodb-use-native-aio=0 --disable-log-bin --performance_schema=0 --innodb-buffer-pool-size=128M" };
  MySQL.deploy.sleepApplication = true;
  MySQL.networking = { privateNetworkEndpoint: "mysql" };
  const mysqlVolumeUa8M = volume("mysql-volume-Ua8M", { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "iad", sizeMB: 500 });
  const api = service("instrument-store-api", {
    start: "node src/server.js",
    preDeploy: "node src/shared/migrate.js",
    healthcheck: "/api/sandbox/limits",
    replicas: 1,
    env: {
      NODE_ENV: "production",
      MYSQL_HOST: MySQL.env.MYSQLHOST,
      MYSQL_PORT: MySQL.env.MYSQLPORT,
      MYSQL_DATABASE: MySQL.env.MYSQLDATABASE,
      MYSQL_USER: MySQL.env.MYSQLUSER,
      MYSQL_PASSWORD: MySQL.env.MYSQLPASSWORD,
      MYSQL_MIGRATION_USER: MySQL.env.MYSQLUSER,
      MYSQL_MIGRATION_PASSWORD: MySQL.env.MYSQLPASSWORD,
    },
  });
  api.deploy.sleepApplication = true;

  return project("cheerful-reprieve", {
    variables: { managed: true },
    resources: [MySQL, mysqlVolumeUa8M, api],
  });
});
