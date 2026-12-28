import { normalizeEgyptPhoneSearch } from './phone';

function quoteFilterValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function buildCustomerSearchFilters(query: string): string[] {
  const searchText = query.replace(/[,*()]/g, ' ').replace(/\s+/g, ' ').trim();
  const filters = searchText
    ? [
        `name.ilike.${quoteFilterValue(`*${searchText}*`)}`,
        `pos_code.ilike.${quoteFilterValue(`*${searchText}*`)}`,
      ]
    : [];
  const { variants } = normalizeEgyptPhoneSearch(query);

  filters.push(
    ...variants
      .filter((variant) => /^\d+$/.test(variant))
      .map((variant) => `phone.ilike.*${variant}*`),
  );
  return filters;
}
