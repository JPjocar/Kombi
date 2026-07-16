import React, { useEffect, useMemo, useRef, useState } from 'react';

import { invalidateRoutesCache } from '@/data/routes-repository';
import type { LatLng } from '@/data/types';
import { supabase } from '@/lib/supabase';
import { parseKml, polylineToEwkt } from '@/utils/kml-parser';

// Notifica al padre cuando montamos con puntos preexistentes (edit mode)
// para que el mapa preview arranque con la geometría actual — no se hace
// en este archivo directamente, pero el hook está listo si se necesita.

/**
 * Shared form for creating OR editing a combi route.
 *
 * Web-only — uses raw HTML elements (input, datalist, color picker, file
 * input). Consumers should be `.web.tsx` files.
 */

type Empresa = { id_empresa: number; nombre: string };

export type RouteFormInitial = {
  empresaName: string;
  codigo: string;
  nombreRuta: string;
  tarifa: number;
  esCircular: boolean;
  colorPrincipal: string;
  colorFranja: string;
  descripcionVisual: string;
  /** Existing point count, shown to the user in edit mode. */
  existingPointCount?: number;
};

export type RouteFormProps = {
  mode: 'create' | 'edit';
  /** Required when `mode === 'edit'`. */
  routeId?: number;
  initial?: RouteFormInitial;
  onSuccess: (routeId: number) => void;
  onCancel?: () => void;
  /**
   * Se dispara cada vez que cambian los puntos parseados del KML. Los
   * consumidores pueden mostrar el recorrido en un mapa preview mientras
   * el admin todavía no envía el form.
   *
   * `points` es la geometría lista para renderear; `[]` significa que
   * no hay KML válido cargado o que se borró la selección.
   */
  onPolylineChange?: (points: LatLng[]) => void;
  /**
   * Se dispara cuando el form pasa de "sin cambios" a "con cambios" (o
   * viceversa). Permite al padre mostrar un warning antes de descartar.
   */
  onDirtyChange?: (dirty: boolean) => void;
};

const DEFAULTS: RouteFormInitial = {
  empresaName: '',
  codigo: '',
  nombreRuta: '',
  tarifa: 1.3,
  esCircular: true,
  colorPrincipal: '#FFFFFF',
  colorFranja: '#1E5AE6',
  descripcionVisual: '',
};

const ARQ_BOUNDS = {
  latMin: -16.7,
  latMax: -16.0,
  lngMin: -71.9,
  lngMax: -71.2,
};

export function RouteForm({
  mode,
  routeId,
  initial,
  onSuccess,
  onCancel,
  onPolylineChange,
  onDirtyChange,
}: RouteFormProps) {
  const init = { ...DEFAULTS, ...(initial ?? {}) };

  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaName, setEmpresaName] = useState(init.empresaName);
  const [codigo, setCodigo] = useState(init.codigo);
  const [nombreRuta, setNombreRuta] = useState(init.nombreRuta);
  const [tarifa, setTarifa] = useState(String(init.tarifa));
  const [esCircular, setEsCircular] = useState(init.esCircular);
  const [colorPrincipal, setColorPrincipal] = useState(init.colorPrincipal);
  const [colorFranja, setColorFranja] = useState(init.colorFranja);
  const [descripcion, setDescripcion] = useState(init.descripcionVisual);

  const [kmlFileName, setKmlFileName] = useState<string | null>(null);
  const [kmlPoints, setKmlPoints] = useState<LatLng[]>([]);
  const [kmlError, setKmlError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Validación por campo con estado "touched" (activado al blur y también
  // al submit para forzar el render de todos los errores en pantalla).
  type FieldName = 'empresaName' | 'codigo' | 'nombreRuta' | 'tarifa' | 'kml';
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const markTouched = (f: FieldName) =>
    setTouched((prev) => (prev[f] ? prev : { ...prev, [f]: true }));

  const fieldErrors = useMemo<Partial<Record<FieldName, string>>>(() => {
    const errs: Partial<Record<FieldName, string>> = {};
    if (!empresaName.trim()) errs.empresaName = 'Ingresa el nombre de la empresa.';
    if (!codigo.trim()) errs.codigo = 'Ingresa el código (ej. L-5).';
    else if (codigo.trim().length > 10) errs.codigo = 'Máximo 10 caracteres.';
    if (!nombreRuta.trim()) errs.nombreRuta = 'Ingresa el nombre de la ruta.';
    const t = parseFloat(tarifa);
    if (!tarifa.trim() || !Number.isFinite(t)) errs.tarifa = 'Ingresa un número válido.';
    else if (t < 0) errs.tarifa = 'La tarifa no puede ser negativa.';
    if (mode === 'create' && kmlPoints.length < 2)
      errs.kml = 'Sube un archivo KML válido con el recorrido.';
    return errs;
  }, [empresaName, codigo, nombreRuta, tarifa, kmlPoints.length, mode]);

  const showErr = (f: FieldName) => (touched[f] ? fieldErrors[f] : undefined);

  // Dirty tracking — cualquier diferencia respecto al `init` significa
  // "cambios sin guardar". Se emite al padre para que dispare warnings.
  const isDirty = useMemo(() => {
    return (
      empresaName !== init.empresaName ||
      codigo !== init.codigo ||
      nombreRuta !== init.nombreRuta ||
      tarifa !== String(init.tarifa) ||
      esCircular !== init.esCircular ||
      colorPrincipal !== init.colorPrincipal ||
      colorFranja !== init.colorFranja ||
      descripcion !== init.descripcionVisual ||
      kmlPoints.length > 0
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    empresaName, codigo, nombreRuta, tarifa, esCircular,
    colorPrincipal, colorFranja, descripcion, kmlPoints.length,
    init.empresaName, init.codigo, init.nombreRuta, init.tarifa,
    init.esCircular, init.colorPrincipal, init.colorFranja, init.descripcionVisual,
  ]);
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Warning nativo del navegador al cerrar/recargar la pestaña con
  // cambios sin guardar. Chrome/Firefox muestran su prompt genérico —
  // no podemos customizar el copy pero al menos evitamos pérdida silente.
  useEffect(() => {
    if (!isDirty || typeof window === 'undefined') return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error: empErr } = await supabase
        .from('empresas_transporte')
        .select('id_empresa, nombre')
        .order('nombre');
      if (empErr) {
        console.warn('[admin] failed to load empresas', empErr);
        return;
      }
      setEmpresas((data ?? []) as Empresa[]);
    })();
  }, []);

  const onPickKml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setKmlError(null);
    setKmlPoints([]);
    const file = e.target.files?.[0];
    if (!file) {
      setKmlFileName(null);
      return;
    }
    setKmlFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseKml(text);
      if (!parsed.found || parsed.points.length < 2) {
        setKmlError('No encontramos una <LineString> con coordenadas válidas.');
        return;
      }
      const outside = parsed.points.filter(
        (p) =>
          p.latitude < ARQ_BOUNDS.latMin ||
          p.latitude > ARQ_BOUNDS.latMax ||
          p.longitude < ARQ_BOUNDS.lngMin ||
          p.longitude > ARQ_BOUNDS.lngMax,
      );
      if (outside.length > parsed.points.length * 0.5) {
        setKmlError('Los puntos parecen fuera de Arequipa. Verifica el archivo.');
        return;
      }
      setKmlPoints(parsed.points);
      onPolylineChange?.(parsed.points);
      if (parsed.name && !nombreRuta) setNombreRuta(parsed.name);
    } catch (err) {
      setKmlError(`No pudimos leer el archivo: ${(err as Error).message}`);
      onPolylineChange?.([]);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Marca todos los campos como touched para mostrar sus errores inline
    // aunque el usuario no haya blureado ninguno.
    setTouched({ empresaName: true, codigo: true, nombreRuta: true, tarifa: true, kml: true });
    if (Object.keys(fieldErrors).length > 0) {
      setError('Revisa los campos marcados y vuelve a intentar.');
      return;
    }
    setSubmitting(true);
    try {
      // 1. Empresa upsert
      const existing = empresas.find(
        (em) => em.nombre.trim().toLowerCase() === empresaName.trim().toLowerCase(),
      );
      let idEmpresa: number;
      if (existing) {
        idEmpresa = existing.id_empresa;
      } else {
        const { data, error: empInsErr } = await supabase
          .from('empresas_transporte')
          .insert({ nombre: empresaName.trim() })
          .select('id_empresa')
          .single();
        if (empInsErr || !data) {
          throw empInsErr ?? new Error('No se pudo crear la empresa');
        }
        idEmpresa = data.id_empresa as number;
        setEmpresas((prev) => [
          ...prev,
          { id_empresa: idEmpresa, nombre: empresaName.trim() },
        ]);
      }

      // 2. Build payload (omit `recorrido` in edit mode if no new KML was uploaded)
      const payload: Record<string, unknown> = {
        id_empresa: idEmpresa,
        codigo: codigo.trim(),
        nombre_ruta: nombreRuta.trim(),
        color_hex: colorPrincipal,
        color_franja: colorFranja,
        descripcion_visual: descripcion.trim() || null,
        tarifa: parseFloat(tarifa),
        // La velocidad_kmh en BD queda en su default (22.0) — la simulación
        // usa `DEFAULT_SIM_SPEED_KMH` desde routes-repository, así no
        // pedimos este dato al admin.
        es_circular: esCircular,
      };
      if (kmlPoints.length >= 2) {
        payload.recorrido = polylineToEwkt(kmlPoints);
      }

      // 3. Insert or update
      let resultId: number;
      if (mode === 'create') {
        const { data, error: insErr } = await supabase
          .from('rutas')
          .insert(payload)
          .select('id_ruta')
          .single();
        if (insErr || !data) throw insErr ?? new Error('Insert sin respuesta');
        resultId = data.id_ruta as number;
      } else {
        if (!routeId) throw new Error('Falta el ID de la ruta para editar');
        const { data, error: updErr } = await supabase
          .from('rutas')
          .update(payload)
          .eq('id_ruta', routeId)
          .select('id_ruta')
          .single();
        if (updErr || !data) throw updErr ?? new Error('Update sin respuesta');
        resultId = data.id_ruta as number;
      }

      invalidateRoutesCache();
      onSuccess(resultId);
    } catch (err) {
      setError(
        `${mode === 'create' ? 'Error al crear' : 'Error al guardar'}: ${
          (err as { message?: string })?.message ?? String(err)
        }`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const empresaSuggestions = useMemo(() => {
    const q = empresaName.trim().toLowerCase();
    if (!q) return empresas.slice(0, 10);
    return empresas.filter((e) => e.nombre.toLowerCase().includes(q)).slice(0, 10);
  }, [empresaName, empresas]);

  const kmlIsRequired = mode === 'create';
  const submitLabel = submitting
    ? 'Guardando...'
    : mode === 'create'
      ? 'Crear ruta'
      : 'Guardar cambios';

  return (
    <form onSubmit={onSubmit} style={S.form} noValidate>
      <Field label="Empresa de transporte" required>
        <input
          list="empresas-list"
          value={empresaName}
          onChange={(e) => setEmpresaName(e.target.value)}
          onBlur={() => markTouched('empresaName')}
          placeholder="Ej. COTUM Express S.A.C."
          style={inputStyle(showErr('empresaName'))}
          aria-invalid={!!showErr('empresaName')}
        />
        <datalist id="empresas-list">
          {empresaSuggestions.map((em) => (
            <option key={em.id_empresa} value={em.nombre} />
          ))}
        </datalist>
        <FieldError message={showErr('empresaName')} />
        {!showErr('empresaName') && (
          <Hint>Si no existe, se creará automáticamente al guardar.</Hint>
        )}
      </Field>

      <Row>
        <Field label="Código corto" required style={{ flex: 1 }}>
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            onBlur={() => markTouched('codigo')}
            placeholder="L-5"
            maxLength={10}
            style={inputStyle(showErr('codigo'))}
            aria-invalid={!!showErr('codigo')}
          />
          <FieldError message={showErr('codigo')} />
        </Field>
        <Field label="Tarifa (S/.)" required style={{ flex: 1 }}>
          <input
            type="number"
            step="0.10"
            min="0"
            value={tarifa}
            onChange={(e) => setTarifa(e.target.value)}
            onBlur={() => markTouched('tarifa')}
            style={inputStyle(showErr('tarifa'))}
            aria-invalid={!!showErr('tarifa')}
          />
          <FieldError message={showErr('tarifa')} />
        </Field>
      </Row>

      <Field label="Nombre de la ruta" required>
        <input
          value={nombreRuta}
          onChange={(e) => setNombreRuta(e.target.value)}
          onBlur={() => markTouched('nombreRuta')}
          placeholder="Ej. Cono Norte – Paucarpata (circular)"
          style={inputStyle(showErr('nombreRuta'))}
          aria-invalid={!!showErr('nombreRuta')}
        />
        <FieldError message={showErr('nombreRuta')} />
      </Field>

      <Row>
        <Field label="Color carrocería" style={{ flex: 1 }}>
          <ColorPair value={colorPrincipal} onChange={setColorPrincipal} />
        </Field>
        <Field label="Color secundario" style={{ flex: 1 }}>
          <ColorPair value={colorFranja} onChange={setColorFranja} />
        </Field>
        <Field label="¿Ruta circular?" style={{ flex: 0 }}>
          <label style={S.checkRow}>
            <input
              type="checkbox"
              checked={esCircular}
              onChange={(e) => setEsCircular(e.target.checked)}
            />
            <span style={{ marginLeft: 8 }}>Sí, es un loop</span>
          </label>
        </Field>
      </Row>

      <Field label="Descripción visual">
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Ej. Combi blanca con franja azul cobalto. Lun-Dom 6am-10pm, frecuencia ~3 min."
          rows={3}
          style={{ ...S.input, fontFamily: 'inherit', resize: 'vertical' }}
        />
      </Field>

      <Field
        label={
          kmlIsRequired
            ? 'Archivo .kml con el recorrido'
            : 'Reemplazar recorrido (.kml, opcional)'
        }
        required={kmlIsRequired}>
        <div style={S.kmlBox}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".kml,application/vnd.google-earth.kml+xml"
            onChange={onPickKml}
            style={S.fileInput}
          />
          {mode === 'edit' && init.existingPointCount && !kmlFileName && (
            <div style={S.kmlStatus}>
              <span style={S.kmlOk}>
                Recorrido actual: {init.existingPointCount} puntos
              </span>
              <Hint>Solo sube otro KML si quieres reemplazar la geometría.</Hint>
            </div>
          )}
          {kmlFileName && (
            <div style={S.kmlStatus}>
              <strong>{kmlFileName}</strong>
              {kmlError ? (
                <span style={S.kmlError}>· {kmlError}</span>
              ) : kmlPoints.length > 0 ? (
                <span style={S.kmlOk}>· ✓ {kmlPoints.length} puntos extraídos</span>
              ) : null}
            </div>
          )}
          <div style={S.kmlInfoBox}>
            <div style={S.kmlInfoTitle}>
              <span aria-hidden style={{ marginRight: 6 }}>📄</span>
              ¿Qué es un archivo KML?
            </div>
            <div style={S.kmlInfoText}>
              KML es el formato estándar que Google Maps usa para exportar
              recorridos. Cada punto del archivo define una coordenada de
              la ruta. Nosotros tomamos la <code style={S.inlineCode}>&lt;LineString&gt;</code> más
              larga del archivo e ignoramos placemarks y estilos.
            </div>
            <ol style={S.kmlSteps}>
              <li>
                Abre{' '}
                <a
                  href="https://www.google.com/maps/d/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={S.kmlLink}>
                  Google My Maps
                </a>{' '}
                y crea un mapa nuevo.
              </li>
              <li>Dibuja tu ruta con la herramienta "Añadir línea".</li>
              <li>
                En el menú del mapa, elige <strong>Exportar a KML/KMZ</strong> y
                marca <strong>"KML (en lugar de KMZ)"</strong>.
              </li>
              <li>Sube ese archivo aquí.</li>
            </ol>
            <a
              href="https://support.google.com/mymaps/answer/3024454?hl=es"
              target="_blank"
              rel="noopener noreferrer"
              style={S.kmlLinkMore}>
              Ver la guía oficial de Google →
            </a>
          </div>
        </div>
        <FieldError message={showErr('kml')} />
      </Field>

      {error && <div style={S.alertError}>{error}</div>}

      <div style={S.actions}>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            style={{ ...S.btn, ...S.btnSecondary }}>
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          style={{
            ...S.btn,
            ...S.btnPrimary,
            opacity: submitting ? 0.6 : 1,
          }}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

function inputStyle(err?: string): React.CSSProperties {
  if (!err) return S.input;
  return {
    ...S.input,
    borderColor: '#DC3B47',
    boxShadow: '0 0 0 3px rgba(220, 59, 71, 0.12)',
  };
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="alert" style={S.fieldError}>
      {message}
    </div>
  );
}

// -------- Small UI primitives --------

function Field({
  label,
  required,
  children,
  style,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...style }}>
      <label style={S.label}>
        {label}
        {required && <span style={{ color: '#E74C5E' }}> *</span>}
      </label>
      {children}
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>{children}</div>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <span style={S.hint}>{children}</span>;
}

function ColorPair({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={S.colorInput}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...S.input, width: 110 }}
      />
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 18 },
  label: { fontSize: 13, fontWeight: 700, color: '#0F1623', letterSpacing: 0.2 },
  hint: { fontSize: 12, color: '#94A0B5', marginTop: 2 },
  input: {
    appearance: 'none',
    // Longhand para permitir override de solo borderColor/boxShadow sin
    // conflicto de shorthand (React warn).
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: '#E3E7F0',
    borderRadius: 12,
    padding: '10px 14px',
    fontSize: 14,
    color: '#0F1623',
    outline: 'none',
    background: '#FFFFFF',
    boxShadow: 'none',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  fieldError: {
    fontSize: 12,
    color: '#8F2028',
    fontWeight: 500,
    lineHeight: 1.4,
    marginTop: 2,
  },
  kmlInfoBox: {
    marginTop: 12,
    padding: 14,
    background: 'rgba(59, 125, 246, 0.06)',
    borderRadius: 10,
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'rgba(59, 125, 246, 0.14)',
  },
  kmlInfoTitle: {
    fontSize: 13,
    fontWeight: 700,
    color: '#1B4FB5',
    marginBottom: 4,
  },
  kmlInfoText: {
    fontSize: 12,
    color: '#4A5170',
    lineHeight: 1.55,
    marginBottom: 10,
  },
  inlineCode: {
    fontFamily: 'ui-monospace, "Cascadia Mono", Menlo, monospace',
    fontSize: 11,
    background: 'rgba(59, 125, 246, 0.10)',
    padding: '1px 5px',
    borderRadius: 4,
  },
  kmlSteps: {
    margin: 0,
    paddingLeft: 20,
    fontSize: 12,
    color: '#4A5170',
    lineHeight: 1.7,
  },
  kmlLink: {
    color: '#1B4FB5',
    fontWeight: 700,
    textDecoration: 'none',
    borderBottomStyle: 'solid',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(27, 79, 181, 0.35)',
  },
  kmlLinkMore: {
    display: 'inline-block',
    marginTop: 10,
    fontSize: 12,
    fontWeight: 700,
    color: '#1B4FB5',
    textDecoration: 'none',
  },
  colorInput: {
    width: 48,
    height: 36,
    border: '1px solid #E3E7F0',
    borderRadius: 8,
    padding: 2,
    background: '#FFFFFF',
    cursor: 'pointer',
  },
  checkRow: {
    display: 'flex',
    alignItems: 'center',
    fontSize: 14,
    color: '#0F1623',
    cursor: 'pointer',
    padding: '10px 0',
  },
  kmlBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: 16,
    border: '1.5px dashed #E3E7F0',
    borderRadius: 12,
    background: '#FAFBFD',
  },
  fileInput: { fontSize: 14 },
  kmlStatus: { fontSize: 13, color: '#5A6478' },
  kmlError: { color: '#E74C5E', marginLeft: 6 },
  kmlOk: { color: '#2ECC71', marginLeft: 6, fontWeight: 600 },
  alertError: {
    padding: '12px 16px',
    borderRadius: 12,
    background: 'rgba(231, 76, 94, 0.1)',
    color: '#B0273E',
    fontSize: 14,
    fontWeight: 600,
  },
  actions: {
    display: 'flex',
    gap: 12,
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  btn: {
    border: 'none',
    padding: '12px 24px',
    borderRadius: 12,
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
  },
  btnPrimary: { background: '#FF6A3D', color: '#FFFFFF' },
  btnSecondary: { background: '#F4F6FB', color: '#0F1623' },
};
