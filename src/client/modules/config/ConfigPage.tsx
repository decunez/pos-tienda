import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Save, Settings, Store } from 'lucide-react';
import type { ConfigData } from '../../../shared/admin';
import { ApiError, apiFetch } from '../../lib/api';

type FormState = {
  nombreComercial: string;
  razonSocial: string;
  ruc: string;
  direccion: string;
  telefono: string;
  correo: string;
  moneda: string;
  simboloMoneda: string;
  impuestoNombre: string;
  impuestoPorcentaje: string;
  prefijoFactura: string;
  siguienteSecuencia: string;
  pieTicket: string;
  arqueoCiego: boolean;
  descuentoMaxCajero: string;
};

const INITIAL_FORM: FormState = {
  nombreComercial: '',
  razonSocial: '',
  ruc: '',
  direccion: '',
  telefono: '',
  correo: '',
  moneda: 'USD',
  simboloMoneda: '$',
  impuestoNombre: 'IVA',
  impuestoPorcentaje: '0',
  prefijoFactura: 'FAC-001',
  siguienteSecuencia: '1',
  pieTicket: '',
  arqueoCiego: false,
  descuentoMaxCajero: '5',
};

function toFormState(cfg: ConfigData): FormState {
  return {
    nombreComercial: cfg.nombreComercial,
    razonSocial: cfg.razonSocial ?? '',
    ruc: cfg.ruc ?? '',
    direccion: cfg.direccion ?? '',
    telefono: cfg.telefono ?? '',
    correo: cfg.correo ?? '',
    moneda: cfg.moneda,
    simboloMoneda: cfg.simboloMoneda,
    impuestoNombre: cfg.impuestoNombre,
    impuestoPorcentaje: String(cfg.impuestoPorcentaje),
    prefijoFactura: cfg.prefijoFactura,
    siguienteSecuencia: String(cfg.siguienteSecuencia),
    pieTicket: cfg.pieTicket,
    arqueoCiego: cfg.arqueoCiego,
    descuentoMaxCajero: String(cfg.descuentoMaxCajero),
  };
}

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

export function ConfigPage() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await apiFetch<{ ok: true; config: ConfigData }>('/api/config');
        if (active) setForm(toFormState(data.config));
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Error al cargar la configuración');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const data = await apiFetch<{ ok: true; config: ConfigData }>('/api/config', {
        method: 'PUT',
        body: JSON.stringify({
          nombreComercial: form.nombreComercial,
          razonSocial: form.razonSocial || null,
          ruc: form.ruc || null,
          direccion: form.direccion || null,
          telefono: form.telefono || null,
          correo: form.correo || null,
          moneda: form.moneda,
          simboloMoneda: form.simboloMoneda,
          impuestoNombre: form.impuestoNombre,
          impuestoPorcentaje: Number(form.impuestoPorcentaje),
          prefijoFactura: form.prefijoFactura,
          siguienteSecuencia: Number(form.siguienteSecuencia),
          pieTicket: form.pieTicket,
          arqueoCiego: form.arqueoCiego,
          descuentoMaxCajero: Number(form.descuentoMaxCajero),
        }),
      });
      setForm(toFormState(data.config));
      setSuccess('Configuración guardada correctamente.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la configuración');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
        Cargando configuración...
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Configuración del negocio</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Datos fiscales, moneda, impuestos y reglas operativas de caja y tickets.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5 flex items-center gap-2.5">
          <Store className="h-5 w-5 text-indigo-500" />
          <h3 className="text-base font-semibold">Identidad del negocio</h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nombreComercial" className={labelClass}>
              Nombre comercial *
            </label>
            <input
              id="nombreComercial"
              type="text"
              required
              value={form.nombreComercial}
              onChange={(e) => setForm({ ...form, nombreComercial: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="razonSocial" className={labelClass}>
              Razón social
            </label>
            <input
              id="razonSocial"
              type="text"
              value={form.razonSocial}
              onChange={(e) => setForm({ ...form, razonSocial: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="ruc" className={labelClass}>
              RUC / Identificación tributaria
            </label>
            <input
              id="ruc"
              type="text"
              maxLength={20}
              value={form.ruc}
              onChange={(e) => setForm({ ...form, ruc: e.target.value })}
              placeholder="Ej. 1790000000001"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="telefono" className={labelClass}>
              Teléfono
            </label>
            <input
              id="telefono"
              type="text"
              maxLength={30}
              value={form.telefono}
              onChange={(e) => setForm({ ...form, telefono: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="correo" className={labelClass}>
              Correo del negocio
            </label>
            <input
              id="correo"
              type="email"
              value={form.correo}
              onChange={(e) => setForm({ ...form, correo: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="direccion" className={labelClass}>
              Dirección
            </label>
            <input
              id="direccion"
              type="text"
              value={form.direccion}
              onChange={(e) => setForm({ ...form, direccion: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5 flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-indigo-500" />
          <h3 className="text-base font-semibold">Impuestos, comprobantes y caja</h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="moneda" className={labelClass}>
              Moneda (ISO) *
            </label>
            <input
              id="moneda"
              type="text"
              required
              maxLength={10}
              value={form.moneda}
              onChange={(e) => setForm({ ...form, moneda: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="simboloMoneda" className={labelClass}>
              Símbolo *
            </label>
            <input
              id="simboloMoneda"
              type="text"
              required
              maxLength={5}
              value={form.simboloMoneda}
              onChange={(e) => setForm({ ...form, simboloMoneda: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="impuestoNombre" className={labelClass}>
              Nombre impuesto *
            </label>
            <input
              id="impuestoNombre"
              type="text"
              required
              maxLength={20}
              value={form.impuestoNombre}
              onChange={(e) => setForm({ ...form, impuestoNombre: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="impuestoPorcentaje" className={labelClass}>
              Porcentaje (%) *
            </label>
            <input
              id="impuestoPorcentaje"
              type="number"
              step="0.01"
              min="0"
              max="100"
              required
              value={form.impuestoPorcentaje}
              onChange={(e) => setForm({ ...form, impuestoPorcentaje: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="prefijoFactura" className={labelClass}>
              Prefijo de comprobante *
            </label>
            <input
              id="prefijoFactura"
              type="text"
              required
              maxLength={20}
              value={form.prefijoFactura}
              onChange={(e) => setForm({ ...form, prefijoFactura: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="siguienteSecuencia" className={labelClass}>
              Siguiente secuencia *
            </label>
            <input
              id="siguienteSecuencia"
              type="number"
              step="1"
              min="1"
              required
              value={form.siguienteSecuencia}
              onChange={(e) => setForm({ ...form, siguienteSecuencia: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="descuentoMaxCajero" className={labelClass}>
              Desc. máx. cajero (%) *
            </label>
            <input
              id="descuentoMaxCajero"
              type="number"
              step="0.01"
              min="0"
              max="100"
              required
              value={form.descuentoMaxCajero}
              onChange={(e) => setForm({ ...form, descuentoMaxCajero: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="pieTicket" className={labelClass}>
              Mensaje al pie del ticket
            </label>
            <input
              id="pieTicket"
              type="text"
              maxLength={255}
              value={form.pieTicket}
              onChange={(e) => setForm({ ...form, pieTicket: e.target.value })}
              className={inputClass}
            />
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2 lg:col-span-4 dark:border-slate-700 dark:bg-slate-800/40">
            <input
              type="checkbox"
              checked={form.arqueoCiego}
              onChange={(e) => setForm({ ...form, arqueoCiego: e.target.checked })}
              className="mt-1 h-4 w-4 rounded accent-indigo-600"
            />
            <span>
              <span className="block text-sm font-medium text-slate-900 dark:text-white">
                Activar arqueo ciego al cerrar caja
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                El cajero ingresa el efectivo contado sin ver el saldo esperado por el sistema.
              </span>
            </span>
          </label>
        </div>
      </section>
    </form>
  );
}