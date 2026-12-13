export function processExport(
  pool: unknown,
  tenant: string,
  serialize: (input: {
    format: "csv" | "xlsx";
    locale: "es-MX" | "en-US";
    fields: { key: string; type: string; currency?: string }[];
    rows: Record<string, unknown>[];
  }) => Promise<Buffer>,
): Promise<boolean>;
