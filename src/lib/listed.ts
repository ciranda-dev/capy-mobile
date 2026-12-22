import { t } from '../i18n'

// Hermes has no Intl.ListFormat; the parts may be elements, so a line can link each name
export function listed<T>(items: T[]): (T | string)[] {
  if (items.length < 2) return items
  const comma = t(', |between names')
  const first = items.slice(0, -1).flatMap((item, i) => (i === 0 ? [item] : [comma, item]))
  return t('{first} and {last}')
    .split(/\{(\w+)\}/)
    .flatMap((part, i) =>
      i % 2 === 0 ? [part] : part === 'first' ? first : [items[items.length - 1]]
    )
}
