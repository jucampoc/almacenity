-- D300: permite resolver únicamente las empresas ligadas al sujeto Google ya verificado por OIDC.
CREATE POLICY "vinculos_google_cuenta_sujeto_verificado" ON "vinculos_google_cuenta"
  FOR SELECT
  USING (
    "sujeto" = NULLIF(current_setting('app.google_consulta_sujeto', true), '')
  );
