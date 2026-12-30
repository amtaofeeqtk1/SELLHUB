/** Exact decimal-string representation of an integer kobo amount on API boundaries. */
export type Kobo = string & { readonly __currencyUnit: 'kobo' };

export const appName = 'SellHub';
