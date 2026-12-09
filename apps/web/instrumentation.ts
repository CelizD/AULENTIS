export function register() {
  if ((process.env.AULENTIS_MODE ?? "demo") !== "demo") {
    throw new Error("Only synthetic demo mode is supported");
  }
}
