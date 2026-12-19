import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Ban, FileText, Printer, Receipt } from 'lucide-react';
import type {
  BusinessFiscalInfo,
  InvoiceDetail,
  PrintFormat,
} from '../../../shared/invoices';
import { PAYMENT_METHOD_LABELS, RECEIPT_TYPE_LABELS } from '../../../shared/pos';
import { ModalShell } from '../inventory/InventoryModals';

function fmtMoney(amount: number, symbol: string): string {
  return `${symbol}${amount.toFixed(2)}`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });
}

function safeLogoUrl(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return null;
}

function buildPrintCss(format: PrintFormat): string {
  const pageSize =
    format === '80mm' ? '80mm auto' : format === '58mm' ? '58mm auto' : 'A4 portrait';
  const pageMargin =
    format === '80mm' ? '2mm' : format === '58mm' ? '1.5mm' : '12mm';

  return `
    @media print {
      @page {
        size: ${pageSize};
        margin: ${pageMargin};
      }
      html, body {
        background: #ffffff !important;
        color: #000000 !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      body > *:not(#invoice-print-portal) {
        display: none !important;
      }
      #invoice-print-portal {
        display: block !important;
        background: #ffffff !important;
        color: #000000 !important;
      }
    }
  `;
}

export function InvoicePrintModal({
  invoice,
  business,
  canVoid,
  onClose,
  onRequestVoid,
}: {
  invoice: InvoiceDetail;
  business: BusinessFiscalInfo;
  canVoid: boolean;
  onClose: () => void;
  onRequestVoid?: (invoice: InvoiceDetail) => void;
}) {
  const [format, setFormat] = useState<PrintFormat>(
    invoice.tipoComprobante === 'factura' ? 'a4' : '80mm'
  );

  const formats: Array<{ value: PrintFormat; label: string; icon: typeof Receipt }> = [
    { value: '80mm', label: 'Térmico 80 mm', icon: Receipt },
    { value: '58mm', label: 'Térmico 58 mm', icon: Receipt },
    { value: 'a4', label: 'Hoja A4', icon: FileText },
  ];

  return (
    <ModalShell
      title={`${RECEIPT_TYPE_LABELS[invoice.tipoComprobante]} ${invoice.numeroComprobante}`}
      onClose={onClose}
      wide
    >
      <style>{buildPrintCss(format)}</style>

      <div className="space-y-4">
        {/* Selector de formato */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {formats.map((item) => {
              const Icon = item.icon;
              const active = format === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setFormat(item.value)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              invoice.estado === 'anulada'
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            {invoice.estado === 'anulada' ? 'Anulada' : 'Completada'}
          </span>
        </div>

        {/* Detalle de anulación */}
        {invoice.estado === 'anulada' && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                Comprobante anulado el {fmtDate(invoice.anuladaEn)}
                {invoice.anuladaPorNombre ? ` por ${invoice.anuladaPorNombre}` : ''}
              </p>
              {invoice.motivoAnulacion && <p className="mt-0.5">Motivo: {invoice.motivoAnulacion}</p>}
            </div>
          </div>
        )}

        {/* Vista previa en papel blanco */}
        <div className="max-h-[58dvh] overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-4 dark:border-slate-800 dark:bg-slate-950">
          <div
            className={`mx-auto bg-white text-black shadow-sm ${
              format === '80mm'
                ? 'w-[300px] p-3'
                : format === '58mm'
                  ? 'w-[224px] p-2.5'
                  : 'w-full max-w-[740px] p-8'
            }`}
          >
            <PrintableDocument invoice={invoice} business={business} format={format} />
          </div>
        </div>

        {/* Acciones */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {canVoid && invoice.estado === 'completada' && onRequestVoid && (
              <button
                type="button"
                onClick={() => onRequestVoid(invoice)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Ban className="h-4 w-4" />
                Anular comprobante
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              <Printer className="h-4 w-4" />
              Imprimir ({format === 'a4' ? 'A4' : format})
            </button>
          </div>
        </div>
      </div>

      {/* Copia dedicada fuera de #root para impresión limpia */}
      {createPortal(
        <div id="invoice-print-portal" className="hidden">
          <div
            style={{
              width: format === '80mm' ? '76mm' : format === '58mm' ? '54mm' : '100%',
              margin: '0 auto',
              background: '#ffffff',
              color: '#000000',
            }}
          >
            <PrintableDocument invoice={invoice} business={business} format={format} />
          </div>
        </div>,
        document.body
      )}
    </ModalShell>
  );
}

function PrintableDocument({
  invoice,
  business,
  format,
}: {
  invoice: InvoiceDetail;
  business: BusinessFiscalInfo;
  format: PrintFormat;
}) {
  const symbol = business.simboloMoneda;
  const logoSrc = safeLogoUrl(business.logoUrl);

  if (format === 'a4') {
    return (
      <div className="space-y-6 font-sans text-xs text-black">
        {invoice.estado === 'anulada' && (
          <div className="border-2 border-black bg-slate-100 px-4 py-2 text-center text-sm font-bold uppercase tracking-widest">
            Comprobante anulado
            {invoice.motivoAnulacion ? ` — ${invoice.motivoAnulacion}` : ''}
          </div>
        )}

        {/* Cabecera fiscal */}
        <div className="flex items-start justify-between gap-6 border-b border-slate-300 pb-4">
          <div className="flex items-start gap-4">
            {logoSrc && (
              <img
                src={logoSrc}
                alt={business.nombreComercial}
                className="h-14 w-14 object-contain"
              />
            )}
            <div className="space-y-0.5">
              <h1 className="text-lg font-bold tracking-tight">{business.nombreComercial}</h1>
              {business.razonSocial && business.razonSocial !== business.nombreComercial && (
                <p className="text-[11px] text-slate-700">{business.razonSocial}</p>
              )}
              {business.ruc && (
                <p className="text-[11px] font-medium">RUC: {business.ruc}</p>
              )}
              {business.direccion && (
                <p className="text-[11px] text-slate-700">{business.direccion}</p>
              )}
              <p className="text-[11px] text-slate-700">
                {[business.telefono && `Tel: ${business.telefono}`, business.correo]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <div className="min-w-[210px] rounded-lg border border-slate-400 p-3 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              {invoice.tipoComprobante === 'factura' ? 'Factura (interna)' : 'Ticket / Nota de venta'}
            </p>
            <p className="mt-1 font-mono text-base font-bold">{invoice.numeroComprobante}</p>
            <p className="mt-1 text-[10px] text-slate-600">Fecha: {fmtDate(invoice.creadoEn)}</p>
            <p className="text-[10px] text-slate-600">
              Cajero: {invoice.usuarioNombre} · Turno #{invoice.cajaTurnoId}
            </p>
          </div>
        </div>

        {/* Datos del cliente */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-300 bg-slate-50 p-3">
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-500">Cliente</p>
            <p className="text-sm font-semibold">{invoice.clienteNombre}</p>
            {invoice.clienteDireccion && (
              <p className="mt-0.5 text-[11px] text-slate-700">
                Dir.: {invoice.clienteDireccion}
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase text-slate-500">Identificación</p>
            <p className="font-mono text-sm font-semibold">{invoice.clienteIdentificacion}</p>
            {(invoice.clienteTelefono || invoice.clienteCorreo) && (
              <p className="mt-0.5 text-[11px] text-slate-700">
                {[invoice.clienteTelefono, invoice.clienteCorreo].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>

        {/* Tabla de ítems */}
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-y border-slate-400 bg-slate-100 text-[10px] font-bold uppercase tracking-wide">
              <th className="px-2 py-2">Cant.</th>
              <th className="px-2 py-2">Descripción</th>
              <th className="px-2 py-2 text-right">P. Unit.</th>
              <th className="px-2 py-2 text-center">Imp.</th>
              <th className="px-2 py-2 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {invoice.items.map((item) => (
              <tr key={item.id}>
                <td className="px-2 py-2 whitespace-nowrap">
                  {item.cantidad} <span className="text-[10px] text-slate-500">{item.unidadMedida}</span>
                </td>
                <td className="px-2 py-2">{item.nombreProducto}</td>
                <td className="px-2 py-2 text-right">{fmtMoney(item.precioUnitario, symbol)}</td>
                <td className="px-2 py-2 text-center text-[10px]">
                  {item.aplicaImpuesto ? invoice.impuestoNombre : '0%'}
                </td>
                <td className="px-2 py-2 text-right font-semibold">
                  {fmtMoney(item.subtotalLinea, symbol)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagos y totales */}
        <div className="grid grid-cols-2 gap-6 pt-2">
          <div className="space-y-2">
            <div className="rounded-lg border border-slate-300 p-3">
              <p className="mb-1.5 text-[10px] font-bold uppercase text-slate-600">
                Formas de pago
              </p>
              <div className="space-y-1">
                {invoice.pagos.map((p) => (
                  <div key={p.id} className="flex justify-between text-[11px]">
                    <span>
                      {PAYMENT_METHOD_LABELS[p.metodo]}
                      {p.referencia ? ` (${p.referencia})` : ''}
                    </span>
                    <span className="font-medium">{fmtMoney(p.monto, symbol)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-200 pt-1 text-[11px]">
                  <span>Recibido / Cambio</span>
                  <span>
                    {fmtMoney(invoice.montoRecibido, symbol)} / {fmtMoney(invoice.cambio, symbol)}
                  </span>
                </div>
              </div>
            </div>
            {invoice.nota && (
              <p className="text-[11px] text-slate-700">
                <strong>Nota:</strong> {invoice.nota}
              </p>
            )}
          </div>

          <div className="space-y-1 rounded-lg border border-slate-300 p-3 text-[11px]">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{fmtMoney(invoice.subtotal, symbol)}</span>
            </div>
            {invoice.descuentoMonto > 0 && (
              <div className="flex justify-between">
                <span>Descuento ({invoice.descuentoPorcentaje}%)</span>
                <span>-{fmtMoney(invoice.descuentoMonto, symbol)}</span>
              </div>
            )}
            {invoice.baseCero > 0 && (
              <div className="flex justify-between">
                <span>Base tarifa 0%</span>
                <span>{fmtMoney(invoice.baseCero, symbol)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>
                Base {invoice.impuestoNombre} ({invoice.impuestoPorcentaje}%)
              </span>
              <span>{fmtMoney(invoice.baseImponible, symbol)}</span>
            </div>
            <div className="flex justify-between">
              <span>{invoice.impuestoNombre}</span>
              <span>{fmtMoney(invoice.impuestoMonto, symbol)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-400 pt-2 text-base font-bold">
              <span>TOTAL</span>
              <span>{fmtMoney(invoice.total, symbol)}</span>
            </div>
          </div>
        </div>

        {/* Pie */}
        <div className="border-t border-slate-300 pt-3 text-center text-[10px] text-slate-600">
          <p className="font-medium text-black">{business.pieTicket}</p>
          <p className="mt-1">
            Documento interno de control · Sin autorización electrónica (base lista para
            integración con SRI).
          </p>
        </div>
      </div>
    );
  }

  // Formato térmico (80 mm / 58 mm)
  const compact = format === '58mm';

  return (
    <div
      className={`font-mono leading-snug text-black ${
        compact ? 'text-[9.5px]' : 'text-[11px]'
      }`}
    >
      {invoice.estado === 'anulada' && (
        <div className="mb-2 border border-black py-1 text-center font-bold uppercase">
          *** ANULADA ***
        </div>
      )}

      <div className="border-b border-dashed border-black pb-2 text-center">
        {logoSrc && (
          <img
            src={logoSrc}
            alt={business.nombreComercial}
            className="mx-auto mb-1 h-10 w-auto object-contain"
          />
        )}
        <p className={compact ? 'text-[11px] font-bold' : 'text-[13px] font-bold'}>
          {business.nombreComercial}
        </p>
        {business.razonSocial && business.razonSocial !== business.nombreComercial && (
          <p>{business.razonSocial}</p>
        )}
        {business.ruc && <p>RUC: {business.ruc}</p>}
        {business.direccion && <p>{business.direccion}</p>}
        {business.telefono && <p>Tel: {business.telefono}</p>}
        {business.correo && <p>{business.correo}</p>}
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black py-2">
        <p className="font-bold uppercase">
          {RECEIPT_TYPE_LABELS[invoice.tipoComprobante]} #{invoice.numeroComprobante}
        </p>
        <p>Fecha: {fmtDate(invoice.creadoEn)}</p>
        <p>Cajero: {invoice.usuarioNombre}</p>
        <p>Cliente: {invoice.clienteNombre}</p>
        <p>ID: {invoice.clienteIdentificacion}</p>
        {invoice.clienteDireccion && <p>Dir: {invoice.clienteDireccion}</p>}
      </div>

      <div className="space-y-1 border-b border-dashed border-black py-2">
        {invoice.items.map((item) => (
          <div key={item.id}>
            <p className="font-semibold">{item.nombreProducto}</p>
            <div className="flex justify-between gap-2">
              <span>
                {item.cantidad} x {fmtMoney(item.precioUnitario, symbol)}
              </span>
              <span className="font-bold">{fmtMoney(item.subtotalLinea, symbol)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black py-2">
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span>{fmtMoney(invoice.subtotal, symbol)}</span>
        </div>
        {invoice.descuentoMonto > 0 && (
          <div className="flex justify-between">
            <span>Desc ({invoice.descuentoPorcentaje}%):</span>
            <span>-{fmtMoney(invoice.descuentoMonto, symbol)}</span>
          </div>
        )}
        {invoice.baseCero > 0 && (
          <div className="flex justify-between">
            <span>Base 0%:</span>
            <span>{fmtMoney(invoice.baseCero, symbol)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>
            {invoice.impuestoNombre} ({invoice.impuestoPorcentaje}%):
          </span>
          <span>{fmtMoney(invoice.impuestoMonto, symbol)}</span>
        </div>
        <div
          className={`flex justify-between pt-1 font-bold ${
            compact ? 'text-[11px]' : 'text-[13px]'
          }`}
        >
          <span>TOTAL:</span>
          <span>{fmtMoney(invoice.total, symbol)}</span>
        </div>
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black py-2">
        {invoice.pagos.map((p) => (
          <div key={p.id} className="flex justify-between">
            <span>
              {PAYMENT_METHOD_LABELS[p.metodo]}
              {p.referencia ? ` (${p.referencia})` : ''}:
            </span>
            <span>{fmtMoney(p.monto, symbol)}</span>
          </div>
        ))}
        <div className="flex justify-between pt-0.5">
          <span>Recibido:</span>
          <span>{fmtMoney(invoice.montoRecibido, symbol)}</span>
        </div>
        <div className="flex justify-between font-bold">
          <span>Cambio:</span>
          <span>{fmtMoney(invoice.cambio, symbol)}</span>
        </div>
        {invoice.nota && <p className="pt-1">Nota: {invoice.nota}</p>}
      </div>

      <div className="pt-2 text-center">
        <p className="font-semibold">{business.pieTicket}</p>
        {invoice.estado === 'anulada' && invoice.motivoAnulacion && (
          <p className="mt-1">Anulación: {invoice.motivoAnulacion}</p>
        )}
        <p className="mt-1 text-[8.5px]">Documento interno no electrónico</p>
      </div>
    </div>
  );
}