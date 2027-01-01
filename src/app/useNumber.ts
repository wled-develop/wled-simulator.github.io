import { useTranslation } from 'react-i18next';

/** Numbers in the format of the page language */
export function useNumber(): (v: number, decimals?: number) => string {
  const { i18n } = useTranslation();
  return (v, decimals = 2) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: decimals }).format(v);
}
