type Kid = Node | string | null | false;
/** Small element builder: h('button.primary', { onclick }, 'Go'). */
export function h<K extends keyof HTMLElementTagNameMap>(spec: K | `${K}.${string}`, props: Partial<HTMLElementTagNameMap[K]> & { data?: Record<string, string> } = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = spec.split('.') as [K, ...string[]];
  const el = document.createElement(tag);
  const { data, ...rest } = props;
  Object.assign(el, rest);
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(data ?? {})) el.dataset[k] = v;
  el.append(...kids.filter((k): k is Node | string => k !== null && k !== false));
  return el;
}
