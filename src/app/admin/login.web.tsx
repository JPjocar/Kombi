import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { authStore, useAuthStore } from '@/state/auth-store';

// Metro/Expo Web resuelve el require de un asset a { uri, width, height }
// en dev y a un URL string en build de producción.
const kombiLogo = require('@/assets/images/kombilogo.png');
const kombiLogoSrc =
  typeof kombiLogo === 'string' ? kombiLogo : (kombiLogo?.uri ?? '');

type FieldErrors = { email?: string; password?: string };
type Touched = { email?: boolean; password?: boolean };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(email: string, password: string): FieldErrors {
  const errs: FieldErrors = {};
  const e = email.trim();
  if (!e) errs.email = 'Ingresa tu correo.';
  else if (!EMAIL_RE.test(e)) errs.email = 'El formato del correo no es válido.';
  if (!password) errs.password = 'Ingresa tu contraseña.';
  else if (password.length < 6) errs.password = 'La contraseña debe tener al menos 6 caracteres.';
  return errs;
}

/**
 * Login del panel.
 *
 * Validación híbrida (Nielsen #1 & #5):
 *  - Errores por campo se activan al hacer BLUR del input (touched).
 *  - Al enviar el form, se marca todo como touched → se muestran todos.
 *  - Los errores se actualizan en vivo mientras el usuario corrige.
 *
 * Layout:
 *  - Card centrado horizontal y verticalmente en escritorio.
 *  - Responsive con `margin: auto` sobre `align-items: flex-start`:
 *    cuando el contenido cabe → se centra; cuando el contenido excede
 *    la altura del viewport → se ancla arriba y scrollea (evita el
 *    clásico "top del card cortado" del flexbox center).
 */
export default function AdminLoginWeb() {
  const session = useAuthStore((s) => s.session);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const loading = useAuthStore((s) => s.loading);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState<Touched>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const errors = validate(email, password);
  const emailErr = touched.email ? errors.email : undefined;
  const passwordErr = touched.password ? errors.password : undefined;

  useEffect(() => {
    if (!loading && session && isAdmin) {
      router.replace('/admin' as never);
    }
  }, [loading, session, isAdmin]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    // Marca todos como touched para que se rendericen los errores por campo
    // aunque el usuario haya hecho submit sin haber blureado.
    setTouched({ email: true, password: true });
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await authStore.signIn(email.trim().toLowerCase(), password);
      const s = authStore.get();
      if (s.session && !s.isAdmin) {
        await authStore.signOut();
        setSubmitError('Esta cuenta no tiene permisos de administrador.');
        return;
      }
      router.replace('/admin' as never);
    } catch (err) {
      setSubmitError(humanize(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={S.page}>
      <main style={S.card} aria-labelledby="login-title">
        <div style={S.logoWrap}>
          <img
            src={kombiLogoSrc}
            alt="Kombi"
            style={S.logo}
            draggable={false}
          />
        </div>
        <div style={S.brandPillRow}>
          <span style={S.brandPill}>Panel de Administración</span>
        </div>
        <h1 id="login-title" style={S.h1}>Ingresa al panel</h1>

        <form onSubmit={onSubmit} style={S.form} noValidate>
          <div style={S.field}>
            <label style={S.label} htmlFor="email">Correo</label>
            <input
              id="email"
              type="email"
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
              placeholder="tucorreo@ejemplo.com"
              style={{
                ...S.input,
                borderColor: emailErr ? '#DC3B47' : S.input.borderColor,
                boxShadow: emailErr
                  ? '0 0 0 3px rgba(220, 59, 71, 0.12)'
                  : S.input.boxShadow,
              }}
              disabled={submitting}
              aria-invalid={!!emailErr}
              aria-describedby={emailErr ? 'email-error' : undefined}
            />
            {emailErr && (
              <div id="email-error" style={S.fieldError} role="alert">
                {emailErr}
              </div>
            )}
          </div>

          <div style={S.field}>
            <label style={S.label} htmlFor="password">Contraseña</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, password: true }))}
              placeholder="••••••••"
              style={{
                ...S.input,
                borderColor: passwordErr ? '#DC3B47' : S.input.borderColor,
                boxShadow: passwordErr
                  ? '0 0 0 3px rgba(220, 59, 71, 0.12)'
                  : S.input.boxShadow,
              }}
              disabled={submitting}
              aria-invalid={!!passwordErr}
              aria-describedby={passwordErr ? 'password-error' : undefined}
            />
            {passwordErr && (
              <div id="password-error" style={S.fieldError} role="alert">
                {passwordErr}
              </div>
            )}
          </div>

          {submitError && (
            <div role="alert" style={S.formError}>
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{
              ...S.btn,
              opacity: submitting ? 0.7 : 1,
              cursor: submitting ? 'progress' : 'pointer',
            }}>
            {submitting ? 'Ingresando…' : 'Iniciar sesión'}
          </button>
        </form>

        <p style={S.footer}>
          ¿Problemas para acceder? Contacta al administrador de la base de datos.
        </p>
      </main>
    </div>
  );
}

function humanize(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? String(err);
  if (/Invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(msg)) return 'Confirma el correo antes de ingresar.';
  if (/rate limit/i.test(msg)) return 'Demasiados intentos. Espera unos minutos.';
  return msg;
}

const S: Record<string, React.CSSProperties> = {
  page: {
    // Scroll container propio (expo-router web wraps con overflow:hidden).
    // align-items: flex-start + margin auto en el card garantiza centrado
    // vertical cuando cabe y anclaje arriba cuando el contenido excede el
    // viewport — sin cortar el top del card.
    height: '100vh',
    overflowY: 'auto',
    background:
      'radial-gradient(circle at 50% 0%, #FFE4D0 0%, #FBF9F5 45%, #F5F2ED 100%)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    padding: '24px 16px',
    boxSizing: 'border-box',
  },
  card: {
    background: '#FFFFFF',
    borderRadius: 22,
    padding: '32px 32px 28px',
    boxShadow:
      '0 1px 2px rgba(10, 15, 36, 0.04), 0 25px 60px rgba(10, 15, 36, 0.10)',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'rgba(10, 15, 36, 0.06)',
    width: '100%',
    maxWidth: 420,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
    // Trick: margin auto en cada lado centra el card cuando cabe y lo deja
    // en el flujo natural (con padding del contenedor) cuando no cabe.
    marginTop: 'auto',
    marginBottom: 'auto',
    boxSizing: 'border-box',
  },
  logoWrap: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: 4,
  },
  logo: {
    height: 84,
    width: 'auto',
    maxWidth: '80%',
    objectFit: 'contain',
    userSelect: 'none' as React.CSSProperties['userSelect'],
    filter: 'drop-shadow(0 6px 18px rgba(255, 106, 61, 0.18))',
  },
  brandPillRow: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: 8,
  },
  brandPill: {
    background: 'rgba(10, 15, 36, 0.05)',
    color: '#4A5170',
    fontSize: 10,
    padding: '4px 12px',
    borderRadius: 999,
    fontWeight: 700,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  h1: {
    margin: '4px 0 20px',
    fontSize: 24,
    fontWeight: 700,
    color: '#0A0F24',
    textAlign: 'center' as React.CSSProperties['textAlign'],
    letterSpacing: -0.3,
  },
  form: { display: 'flex', flexDirection: 'column', gap: 14 },
  field: { display: 'flex', flexDirection: 'column', gap: 6 },
  label: {
    fontSize: 13,
    fontWeight: 600,
    color: '#0A0F24',
    letterSpacing: 0.1,
  },
  input: {
    appearance: 'none',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'rgba(10, 15, 36, 0.12)',
    borderRadius: 12,
    padding: '12px 14px',
    fontSize: 15,
    color: '#0A0F24',
    outline: 'none',
    background: '#FFFFFF',
    boxShadow: '0 1px 2px rgba(10, 15, 36, 0.03)',
    transition: 'border-color 0.15s, box-shadow 0.15s',
    fontFamily: 'inherit',
  },
  fieldError: {
    fontSize: 12,
    color: '#8F2028',
    fontWeight: 500,
    marginTop: 2,
    lineHeight: 1.45,
  },
  formError: {
    marginTop: 4,
    padding: '10px 14px',
    borderRadius: 12,
    background: 'rgba(220, 59, 71, 0.10)',
    color: '#8F2028',
    fontSize: 13,
    fontWeight: 600,
  },
  btn: {
    marginTop: 8,
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    padding: '13px 16px',
    borderRadius: 12,
    fontSize: 14,
    fontWeight: 700,
    background: 'linear-gradient(180deg, #FF784D 0%, #FF5A24 100%)',
    color: '#FFFFFF',
    boxShadow: '0 4px 14px rgba(255, 106, 61, 0.30), inset 0 1px 0 rgba(255,255,255,0.25)',
    letterSpacing: 0.2,
    fontFamily: 'inherit',
  },
  footer: {
    marginTop: 20,
    fontSize: 12,
    color: 'rgba(10, 15, 36, 0.5)',
    textAlign: 'center' as React.CSSProperties['textAlign'],
  },
};
