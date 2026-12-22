/** A series stores the answers of each submitted item as one more ciphertext, each preceded by `$`. */
export function countSubmittedSeriesItems(encryptedData: null | string): number {
  return encryptedData?.startsWith('$') ? encryptedData.slice(1).split('$').length : 0;
}
