-- =============================================================================
-- Kombi migration: admin auth + tablas de combis
--
-- Ejecutar UNA VEZ en el SQL Editor de Supabase después del seed inicial.
-- Este script:
--   1. Crea la tabla `combis`.
--   2. Habilita Row Level Security en `combis`, `rutas` y `empresas_transporte`.
--   3. Crea políticas: lectura pública, escritura solo para role='admin'.
--   4. Instrucciones para crear el usuario admin inicial.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Tabla `combis`
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS combis (
  id_combi   SERIAL PRIMARY KEY,
  id_ruta    INTEGER NOT NULL REFERENCES rutas(id_ruta) ON DELETE CASCADE,
  placa      VARCHAR(20) NOT NULL UNIQUE,
  operativa  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_combis_ruta ON combis(id_ruta);
CREATE INDEX IF NOT EXISTS idx_combis_ruta_operativa
  ON combis(id_ruta, operativa);


-- ---------------------------------------------------------------------------
-- 2) RLS on
-- ---------------------------------------------------------------------------
ALTER TABLE combis                ENABLE ROW LEVEL SECURITY;
ALTER TABLE rutas                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE empresas_transporte   ENABLE ROW LEVEL SECURITY;


-- ---------------------------------------------------------------------------
-- 3) Políticas
--    Lectura pública (para que la app de pasajeros funcione con la anon key).
--    Escritura restringida al role 'admin' vía app_metadata.
-- ---------------------------------------------------------------------------

-- Lectura pública
DROP POLICY IF EXISTS "public read combis"    ON combis;
DROP POLICY IF EXISTS "public read rutas"     ON rutas;
DROP POLICY IF EXISTS "public read empresas"  ON empresas_transporte;

CREATE POLICY "public read combis"   ON combis                FOR SELECT USING (true);
CREATE POLICY "public read rutas"    ON rutas                 FOR SELECT USING (true);
CREATE POLICY "public read empresas" ON empresas_transporte   FOR SELECT USING (true);

-- Función helper para chequear el role del JWT actual
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin',
    false
  );
$$;

-- combis: solo admin escribe
DROP POLICY IF EXISTS "admin write combis" ON combis;
CREATE POLICY "admin write combis" ON combis
  FOR ALL
  USING      (public.is_admin())
  WITH CHECK (public.is_admin());

-- rutas: solo admin escribe
DROP POLICY IF EXISTS "admin write rutas" ON rutas;
CREATE POLICY "admin write rutas" ON rutas
  FOR ALL
  USING      (public.is_admin())
  WITH CHECK (public.is_admin());

-- empresas_transporte: solo admin escribe
DROP POLICY IF EXISTS "admin write empresas" ON empresas_transporte;
CREATE POLICY "admin write empresas" ON empresas_transporte
  FOR ALL
  USING      (public.is_admin())
  WITH CHECK (public.is_admin());


-- ---------------------------------------------------------------------------
-- 4) Crear el usuario admin inicial
--
-- 4.a  En Supabase Dashboard → Authentication → Users → "Add user"
--      (NO invite, "Create new user"):
--
--        Email:    jpjocar.6@gmail.com
--        Password: Kombi.Aqp!2026
--        Auto-confirm: SÍ
--
-- 4.b  Luego correr este bloque para asignarle el role admin en el
--      app_metadata (esto solo se puede hacer con la service_role, y el
--      SQL Editor de Supabase corre como service_role, así que funciona):
-- ---------------------------------------------------------------------------
UPDATE auth.users
   SET raw_app_meta_data =
       COALESCE(raw_app_meta_data, '{}'::jsonb)
       || jsonb_build_object('role', 'admin')
 WHERE email = 'jpjocar.6@gmail.com';

-- Verifica que quedó bien:
--   SELECT email, raw_app_meta_data FROM auth.users WHERE email = 'jpjocar.6@gmail.com';
-- Debería devolver: {"role": "admin", ...}


-- =============================================================================
-- Fin de la migración.
-- =============================================================================
