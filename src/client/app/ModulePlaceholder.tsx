import type { NavItem } from './navigation';

export function ModulePlaceholder({ item }: { item: NavItem }) {
  const Icon = item.icon;

  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900 sm:p-12">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
        <Icon className="h-6 w-6" />
      </div>
      <span className="mt-4 inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
        Programado para {item.fase}
      </span>
      <h2 className="mt-3 text-xl font-semibold tracking-tight">{item.label}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
        {item.description}
      </p>
    </div>
  );
}