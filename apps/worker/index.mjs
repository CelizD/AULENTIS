import { config } from "@aulentis/runtime";
config();
console.log(JSON.stringify({ event: "worker.idle", mode: "demo" }));
// No queue yet: keep process idle and stop cleanly. F09 introduces durable jobs.
const timer = setInterval(() => {}, 60000);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => clearInterval(timer));
