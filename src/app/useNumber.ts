import { useTranslation } from 'react-i18next';

/** Numbers in the format of the page language */
export function useNumber(): (v: number) => string {
  const { i18n } = useTranslation();
  return (v) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(v);
}
