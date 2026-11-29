// 使用者輸入的共用檢查：擋掉 Postgres 收不下、會變成 500 的值。
/** serial 主鍵：1～2^31−1 的整數 */
export const isRowId = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 2_147_483_647;

/** text 欄位不收控制字元（含 NUL）；換行與定位在單行欄位也沒有意義 */
// eslint-disable-next-line no-control-regex
export const hasControlChar = (s: string): boolean => /[\u0000-\u001f\u007f]/.test(s);
