import { router } from 'expo-router';
import React from 'react';
import { createPortal } from 'react-dom';

import { authStore, useAuthStore } from '@/state/auth-store';

/**
 * Design tokens del panel admin.
 *
 * Paleta premium inspirada en Apple + acentos cálidos. Superficies muy
 * blancas con sombras multi-capa (elevación sutil), hairline borders,
 * tipografía apretada en títulos, y uso restringido del color primario
 * como acento en vez de background dominante.
 */
export const AdminTokens = {
  // Text
  ink: '#0A0F24',
  inkSoft: '#4A5170',
  inkFaint: '#8B92AB',
  inkOnDark: '#FFFFFF',

  // Brand (Kombi orange, más restringido)
  primary: '#FF6A3D',
  primaryDark: '#E5522A',
  primarySoft: '#FFEEE6',
  primaryTint: 'rgba(255, 106, 61, 0.06)',

  // Accent (sofisticado indigo, para preview/info)
  accent: '#4F52D6',
  accentSoft: '#EEEEF9',

  // Status
  success: '#10A66E',
  successSoft: '#E3F5EC',
  danger: '#DC3B47',
  dangerSoft: '#FCE7E9',
  warning: '#C68B00',
  warningSoft: '#FBF0D9',
  info: '#3B7DF6',
  infoSoft: '#E7F0FE',

  // Structural — hairline borders casi invisibles al estilo Apple
  border: 'rgba(10, 15, 36, 0.06)',
  borderStrong: 'rgba(10, 15, 36, 0.10)',
  divider: 'rgba(10, 15, 36, 0.05)',

  // Surfaces
  surface: '#FFFFFF',
  surfaceMuted: '#F8F6F1',
  surfaceSubtle: '#FBFAF7',

  // Page background — cream premium con degradado sutil
  pageBg: 'linear-gradient(180deg, #FBF9F5 0%, #F5F2ED 100%)',

  // Elevation (multi-layer, sutil)
  cardShadow:
    '0 1px 2px rgba(10, 15, 36, 0.04), 0 8px 24px rgba(10, 15, 36, 0.05)',
  cardShadowHover:
    '0 4px 8px rgba(10, 15, 36, 0.06), 0 16px 40px rgba(10, 15, 36, 0.09)',
  cardShadowElevated:
    '0 2px 4px rgba(10, 15, 36, 0.05), 0 24px 60px rgba(10, 15, 36, 0.12)',

  // Glass
  glassBg: 'rgba(255, 255, 255, 0.72)',
  glassBgStrong: 'rgba(255, 255, 255, 0.88)',
  glassBorder: 'rgba(255, 255, 255, 0.7)',
  glassShadow:
    '0 8px 32px rgba(10, 15, 36, 0.08), inset 0 1px 0 rgba(255,255,255,0.75)',

  // Radius
  rSm: 8,
  rMd: 12,
  rLg: 16,
  rXl: 20,
  rPill: 999,
};

/**
 * Navbar glass, full-width, fixed en el top.
 */
export function AdminNavbar() {
  const email = useAuthStore((s) => s.user?.email ?? null);
  const [confirmingLogout, setConfirmingLogout] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [logoutError, setLogoutError] = React.useState<string | null>(null);

  const performLogout = async () => {
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await authStore.signOut();
      setConfirmingLogout(false);
      router.replace('/admin/login' as never);
    } catch (e) {
      setLogoutError((e as Error)?.message ?? 'Error desconocido.');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <nav style={S.nav} aria-label="Barra superior">
      <div className="admin-nav-inner" style={S.navInner}>
        <div style={S.brandGroup}>
          <div style={S.brandLogo}>
            <div style={S.brandLogoInner}>
              <span style={S.brandLogoText}>K</span>
            </div>
          </div>
          <div style={S.brandTextGroup}>
            <span style={S.brandName}>Kombi</span>
            <span className="admin-brand-pill" style={S.brandPill}>Panel Admin</span>
          </div>
        </div>

        <div style={S.userGroup}>
          {email && (
            <>
              <div className="admin-user-info" style={S.userInfo}>
                <div style={S.userAvatar} aria-hidden>
                  {email[0]?.toUpperCase()}
                </div>
                <div style={S.userText}>
                  <span style={S.userRole}>Administrador</span>
                  <span style={S.userEmail} title={email}>{email}</span>
                </div>
              </div>
              <div
                className="admin-user-avatar-mobile"
                style={S.userAvatarMobile}
                title={email}
                aria-label={`Sesión de ${email}`}>
                {email[0]?.toUpperCase()}
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => setConfirmingLogout(true)}
            style={S.logoutBtn}
            aria-label="Cerrar sesión">
            <span style={S.logoutIcon} aria-hidden>↪</span>
            <span className="admin-logout-label">Salir</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmingLogout}
        title="¿Cerrar sesión?"
        description={
          logoutError ? (
            <span style={{ color: '#8F2028' }}>{logoutError}</span>
          ) : (
            <>
              Vas a cerrar la sesión de <strong>{email ?? 'esta cuenta'}</strong>.
              Tendrás que volver a iniciar sesión para acceder al panel.
            </>
          )
        }
        confirmLabel="Cerrar sesión"
        cancelLabel="Cancelar"
        kind="primary"
        busy={loggingOut}
        onConfirm={performLogout}
        onCancel={() => {
          setConfirmingLogout(false);
          setLogoutError(null);
        }}
      />
    </nav>
  );
}

// -------- UI atoms compartidos --------

export const AdminButton = {
  Primary: (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...p} style={{ ...atomStyles.btn, ...atomStyles.btnPrimary, ...(p.style ?? {}) }} />
  ),
  Ghost: (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...p} style={{ ...atomStyles.btn, ...atomStyles.btnGhost, ...(p.style ?? {}) }} />
  ),
  Danger: (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...p} style={{ ...atomStyles.btn, ...atomStyles.btnDanger, ...(p.style ?? {}) }} />
  ),
  Subtle: (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...p} style={{ ...atomStyles.btn, ...atomStyles.btnSubtle, ...(p.style ?? {}) }} />
  ),
};

export function AdminAlert({
  kind,
  children,
  onDismiss,
}: {
  kind: 'success' | 'error' | 'info';
  children: React.ReactNode;
  onDismiss?: () => void;
}) {
  const map = {
    success: { bg: AdminTokens.successSoft, color: '#0A6D48', icon: '✓' },
    error: { bg: AdminTokens.dangerSoft, color: '#8F2028', icon: '⚠' },
    info: { bg: AdminTokens.infoSoft, color: '#1B4FB5', icon: 'ℹ' },
  }[kind];
  return (
    <div style={{ ...atomStyles.alert, background: map.bg, color: map.color }} role="status">
      <span style={atomStyles.alertIcon} aria-hidden>{map.icon}</span>
      <span style={{ flex: 1 }}>{children}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar aviso"
          style={atomStyles.alertClose}>
          ×
        </button>
      )}
    </div>
  );
}

// -------- Modal de confirmación --------

/**
 * ConfirmDialog — modal centrado para acciones destructivas irreversibles.
 *
 * Nielsen #5 (error prevention): pausa antes de una acción de riesgo con
 * lenguaje explícito ("acción permanente").
 *
 * A11y: ESC cierra, focus trap básico (el botón cancelar recibe el foco
 * inicial para prevenir "click accidental en confirmar").
 */
export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  kind?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  kind = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Focus inicial en cancelar (previene confirm accidental por Enter).
    const t = setTimeout(() => cancelRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open, busy, onCancel]);

  if (!open) return null;
  // SSR guard — react-dom's createPortal necesita `document`. Y además el
  // portal escapa el subárbol del navbar, cuyo `backdrop-filter` crea un
  // containing block que contiene los descendientes position:fixed y
  // encierra el modal dentro de los 64px del navbar. Renderizando en
  // document.body el modal cubre el viewport completo.
  if (typeof document === 'undefined') return null;

  const iconMap = {
    danger: { icon: '⚠', color: '#8F2028', bg: AdminTokens.dangerSoft },
    primary: { icon: '?', color: AdminTokens.primary, bg: AdminTokens.primarySoft },
  };
  const iconStyle = iconMap[kind];

  return createPortal(
    <div
      style={modalStyles.backdrop}
      onClick={busy ? undefined : onCancel}
      role="presentation">
      <div
        style={modalStyles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-desc"
        onClick={(e) => e.stopPropagation()}>
        <div style={{ ...modalStyles.icon, background: iconStyle.bg, color: iconStyle.color }} aria-hidden>
          {iconStyle.icon}
        </div>
        <h2 id="confirm-title" style={modalStyles.title}>{title}</h2>
        <div id="confirm-desc" style={modalStyles.desc}>{description}</div>
        <div style={modalStyles.actions}>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            style={{ ...atomStyles.btn, ...atomStyles.btnGhost, ...modalStyles.actionBtn }}>
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            style={{
              ...atomStyles.btn,
              ...(kind === 'danger' ? modalStyles.confirmDanger : atomStyles.btnPrimary),
              ...modalStyles.actionBtn,
              opacity: busy ? 0.7 : 1,
              cursor: busy ? 'progress' : 'pointer',
            }}>
            {busy ? '…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// -------- Styles --------

const NAVBAR_HEIGHT = 64;
export const NAVBAR_HEIGHT_PX = NAVBAR_HEIGHT;

const S: Record<string, React.CSSProperties> = {
  nav: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: NAVBAR_HEIGHT,
    zIndex: 100,
    background: AdminTokens.glassBg,
    backdropFilter: 'blur(24px) saturate(200%)',
    WebkitBackdropFilter: 'blur(24px) saturate(200%)',
    borderBottomStyle: 'solid',
    borderBottomWidth: 1,
    borderBottomColor: AdminTokens.border,
  },
  navInner: {
    height: '100%',
    padding: '0 24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    // fontFamily heredada de body (Inter global inyectada).
  },
  brandGroup: { display: 'flex', alignItems: 'center', gap: 12 },
  brandLogo: {
    width: 38,
    height: 38,
    borderRadius: 11,
    background: 'linear-gradient(135deg, #FF6A3D 0%, #E5522A 100%)',
    padding: 2,
    boxShadow: '0 6px 18px rgba(255, 106, 61, 0.30)',
  },
  brandLogoInner: {
    width: '100%',
    height: '100%',
    borderRadius: 9,
    background: '#FFFFFF',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoText: {
    fontSize: 17,
    fontWeight: 900,
    color: '#FF6A3D',
    letterSpacing: -0.5,
  },
  brandTextGroup: { display: 'flex', flexDirection: 'column', gap: 2 },
  brandName: {
    fontSize: 15,
    fontWeight: 700,
    color: AdminTokens.ink,
    letterSpacing: -0.3,
    lineHeight: 1,
  },
  brandPill: {
    fontSize: 10,
    color: AdminTokens.inkSoft,
    fontWeight: 600,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    lineHeight: 1,
  },
  userGroup: { display: 'flex', alignItems: 'center', gap: 12 },
  userInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '5px 12px 5px 5px',
    borderRadius: 999,
    background: 'rgba(255,255,255,0.5)',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.border,
  },
  userAvatar: {
    width: 30,
    height: 30,
    borderRadius: 999,
    background: 'linear-gradient(135deg, #FFAB8B 0%, #FF6A3D 100%)',
    color: '#FFFFFF',
    fontWeight: 800,
    fontSize: 13,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)',
  },
  // Solo se muestra en mobile (default: none), display: 'flex' via media query.
  userAvatarMobile: {
    width: 34,
    height: 34,
    borderRadius: 999,
    background: 'linear-gradient(135deg, #FFAB8B 0%, #FF6A3D 100%)',
    color: '#FFFFFF',
    fontWeight: 800,
    fontSize: 14,
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 3px 10px rgba(255, 106, 61, 0.25), inset 0 1px 0 rgba(255,255,255,0.4)',
    cursor: 'default',
  },
  userText: { display: 'flex', flexDirection: 'column', lineHeight: 1.2 },
  userRole: {
    fontSize: 10,
    fontWeight: 700,
    color: AdminTokens.inkSoft,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  userEmail: {
    fontSize: 12,
    fontWeight: 600,
    color: AdminTokens.ink,
    maxWidth: 200,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  logoutBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '8px 14px',
    borderRadius: 999,
    background: '#FFFFFF',
    color: AdminTokens.ink,
    fontSize: 13,
    fontWeight: 600,
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.border,
    cursor: 'pointer',
    transition: 'background 0.15s',
    fontFamily: 'inherit',
  },
  logoutIcon: { fontSize: 14, lineHeight: 1, transform: 'rotate(180deg)' },
};

const atomStyles: Record<string, React.CSSProperties> = {
  btn: {
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'transparent',
    padding: '10px 18px',
    borderRadius: 12,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.18s cubic-bezier(0.4, 0, 0.2, 1)',
    fontFamily: 'inherit',
    letterSpacing: 0.1,
  },
  btnPrimary: {
    background: 'linear-gradient(180deg, #FF784D 0%, #FF5A24 100%)',
    color: '#FFFFFF',
    boxShadow: '0 4px 14px rgba(255, 106, 61, 0.30), inset 0 1px 0 rgba(255,255,255,0.25)',
  },
  btnGhost: {
    background: '#FFFFFF',
    color: AdminTokens.ink,
    borderColor: AdminTokens.borderStrong,
    boxShadow: '0 1px 2px rgba(10,15,36,0.03)',
  },
  btnSubtle: {
    background: AdminTokens.surfaceMuted,
    color: AdminTokens.ink,
    borderColor: 'transparent',
  },
  btnDanger: {
    background: AdminTokens.dangerSoft,
    color: '#8F2028',
    borderColor: 'transparent',
  },
  alert: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '11px 14px',
    borderRadius: 12,
    fontSize: 13,
    fontWeight: 500,
    lineHeight: 1.5,
  },
  alertIcon: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 22,
    height: 22,
    borderRadius: 999,
    background: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    fontWeight: 800,
    flexShrink: 0,
  },
  alertClose: {
    background: 'transparent',
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    cursor: 'pointer',
    fontSize: 20,
    color: 'inherit',
    padding: '0 4px',
    lineHeight: 1,
  },
};

const modalStyles: Record<string, React.CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(10, 15, 36, 0.42)',
    backdropFilter: 'blur(6px)',
    WebkitBackdropFilter: 'blur(6px)',
    zIndex: 500,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    animation: 'admin-fade-in 0.15s ease-out',
  },
  dialog: {
    background: '#FFFFFF',
    borderRadius: 20,
    padding: '28px 28px 20px',
    maxWidth: 440,
    width: '100%',
    boxShadow:
      '0 25px 50px rgba(10, 15, 36, 0.25), 0 12px 24px rgba(10, 15, 36, 0.15)',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.border,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center' as React.CSSProperties['textAlign'],
    animation: 'admin-scale-in 0.18s cubic-bezier(0.34, 1.56, 0.64, 1)',
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 24,
    fontWeight: 900,
    marginBottom: 14,
  },
  title: {
    margin: 0,
    fontSize: 20,
    fontWeight: 700,
    color: AdminTokens.ink,
    letterSpacing: -0.3,
  },
  desc: {
    marginTop: 8,
    marginBottom: 22,
    fontSize: 14,
    color: AdminTokens.inkSoft,
    lineHeight: 1.55,
  },
  actions: {
    display: 'flex',
    gap: 10,
    width: '100%',
  },
  actionBtn: {
    flex: 1,
    padding: '12px 18px',
    fontSize: 14,
  },
  confirmDanger: {
    background: 'linear-gradient(180deg, #E24552 0%, #C42836 100%)',
    color: '#FFFFFF',
    boxShadow: '0 4px 14px rgba(220, 59, 71, 0.32), inset 0 1px 0 rgba(255,255,255,0.20)',
  },
};

/**
 * Font family cascade — Inter primero, fallbacks del sistema para no
 * romper si Google Fonts falla al cargar.
 */
export const ADMIN_FONT =
  '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/**
 * Inject Inter (Google Fonts) + keyframes + reglas responsivas.
 *
 * BREAKPOINT móvil: 900px. Debajo de eso el layout cambia a stack:
 *   - navbar sigue arriba (mismo)
 *   - mapa fijo debajo, edge-to-edge, mitad de la altura visible
 *   - panel izquierdo pasa a ancho completo, empieza debajo del mapa
 *
 * Usamos !important sobre las clases porque los inline styles del JSX
 * ganan por defecto en cascada.
 */
if (typeof document !== 'undefined' && !document.getElementById('admin-global-styles')) {
  // Preconnect a los CDNs de fonts para acelerar la primera carga.
  const pc1 = document.createElement('link');
  pc1.rel = 'preconnect';
  pc1.href = 'https://fonts.googleapis.com';
  document.head.appendChild(pc1);
  const pc2 = document.createElement('link');
  pc2.rel = 'preconnect';
  pc2.href = 'https://fonts.gstatic.com';
  pc2.crossOrigin = 'anonymous';
  document.head.appendChild(pc2);

  const fontLink = document.createElement('link');
  fontLink.rel = 'stylesheet';
  fontLink.href =
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap';
  document.head.appendChild(fontLink);

  const styleEl = document.createElement('style');
  styleEl.id = 'admin-global-styles';
  styleEl.textContent = `
    html, body, #root {
      font-family: ${ADMIN_FONT};
      font-feature-settings: 'cv11', 'ss01', 'ss03';
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    input, button, textarea, select {
      font-family: inherit;
    }

    @keyframes admin-fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes admin-scale-in {
      from { opacity: 0; transform: scale(0.94) translateY(4px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    @keyframes admin-preview-pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.55; }
    }

    /* ========================================================
       RESPONSIVE — pantallas chicas: mapa arriba, panel abajo
       ======================================================== */
    @media (max-width: 900px) {
      .admin-left-col {
        width: 100vw !important;
        padding-top: calc(64px + (100vh - 64px) / 2 + 20px) !important;
        padding-left: 20px !important;
        padding-right: 20px !important;
      }
      .admin-right-col {
        left: 0 !important;
        width: 100vw !important;
        height: calc((100vh - 64px) / 2) !important;
      }
      .admin-map-canvas {
        border-left: none !important;
        border-bottom-style: solid !important;
        border-bottom-width: 1px !important;
        border-bottom-color: rgba(10, 15, 36, 0.10) !important;
      }
      /* Navbar: hide el bloque de user info; deja avatar + logout */
      .admin-user-info { display: none !important; }
      .admin-user-avatar-mobile { display: inline-flex !important; }
      /* Route form card: reduce padding en mobile */
      .admin-form-card { padding: 20px !important; }
    }

    /* Muy chico: reduce el navbar horizontal padding */
    @media (max-width: 480px) {
      .admin-nav-inner { padding: 0 14px !important; }
      .admin-brand-pill { display: none !important; }
    }
  `;
  document.head.appendChild(styleEl);
}
