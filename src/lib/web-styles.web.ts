/**
 * Side-effect module: inyecta al head del documento las cosas que la app
 * necesita en cliente web:
 *   - Preconnect + carga de la familia Inter (Google Fonts).
 *   - Reglas globales (font-family, antialiasing, focus rings).
 *   - Keyframes de animación reutilizables.
 *   - Media queries responsivas para el panel admin.
 *
 * Se importa desde `src/app/_layout.tsx`, que corre para todas las rutas
 * (pasajero + admin). En native Metro resuelve `web-styles.ts` (stub
 * vacío) y esto no se ejecuta.
 *
 * Diseñado para correr una sola vez: guard con `getElementById`.
 */

const STYLE_ID = 'kombi-global-styles';

if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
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

  // Cargar Inter con los pesos que usamos en la app.
  const fontLink = document.createElement('link');
  fontLink.rel = 'stylesheet';
  fontLink.href =
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap';
  document.head.appendChild(fontLink);

  // Reglas globales.
  const styleEl = document.createElement('style');
  styleEl.id = STYLE_ID;
  styleEl.textContent = `
    /* Font family universal — mismo Inter en admin y pasajero web.
       ThemedText en pasajero usa var(--font-display) via Fonts.web
       (ver theme.ts + global.css), que ya arranca con Inter. */
    html, body, #root {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      font-feature-settings: 'cv11', 'ss01', 'ss03';
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    input, button, textarea, select {
      font-family: inherit;
    }

    /* Focus rings visibles (WCAG 2.4.7). Solo :focus-visible para no
       polucionar clicks del mouse. Naranja Kombi transluído + offset. */
    button:focus-visible,
    input:focus-visible,
    select:focus-visible,
    textarea:focus-visible,
    a:focus-visible,
    [role="button"]:focus-visible,
    [tabindex]:focus-visible {
      outline: none;
      box-shadow: 0 0 0 3px rgba(255, 106, 61, 0.42);
      border-radius: inherit;
    }
    /* Inputs con estado inválido tienen su propio halo rojo; no lo pisamos. */
    input[aria-invalid="true"]:focus-visible,
    textarea[aria-invalid="true"]:focus-visible,
    select[aria-invalid="true"]:focus-visible {
      box-shadow: 0 0 0 3px rgba(220, 59, 71, 0.28);
    }

    /* Respeta prefers-reduced-motion (WCAG 2.3.3). */
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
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
    @keyframes kombi-skeleton-shimmer {
      0% { background-position: -200% 0; }
      100% { background-position: 200% 0; }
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
      .admin-user-info { display: none !important; }
      .admin-user-avatar-mobile { display: inline-flex !important; }
      .admin-form-card { padding: 20px !important; }
    }

    @media (max-width: 480px) {
      .admin-nav-inner { padding: 0 14px !important; }
      .admin-brand-pill { display: none !important; }
    }
  `;
  document.head.appendChild(styleEl);
}

export {};
