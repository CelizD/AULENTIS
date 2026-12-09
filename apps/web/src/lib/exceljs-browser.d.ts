// Browser bundle exposes Workbook; avoids loading server-only unzipper/S3 code in SSR.
declare module "exceljs/dist/exceljs.min.js" {
  export { Workbook } from "exceljs";
}
