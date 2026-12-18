# Runbook — Respuesta a incidentes (errores / downtime)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-293 |
| **Audience** | Gabriel / on-call |
| **Cost** | Free tooling only (Sentry Developer, UptimeRobot opcional) |

> Privacy: no pegar datos de clientes, payloads Stripe, ni secrets en issues públicos del repo.  
> **Emails a clientes finales:** prohibidos sin aprobación explícita de Gabriel.

## 1. Detectar

Señales:

1. **Email Sentry** — new issue, regression o spike (production).
2. **Email UptimeRobot** (si está configurado) — `/api/health` down.
3. Reporte humano (office/técnico) con **ID de error** de la pantalla de boundary.

Abrir el issue en Sentry: `environment`, `release` (git SHA), tags `company_id` / `role` (sin PII).

## 2. Evaluar

| Severidad | Ejemplos | Banner |
|-----------|----------|--------|
| **info** | Degradación menor, mensaje preventivo | Opcional |
| **warning** | Feature rota (p. ej. reportes) pero login OK | Recomendado |
| **critical** | Login, billing webhook, o app inutilizable | **Sí**, no dismissible |

Preguntas rápidas:

- ¿Afecta production o solo preview?
- ¿Hay deploy reciente? (`release` SHA → revert candidate)
- ¿DB up? (`GET /api/health`)

## 3. Encender banner (sin deploy)

Usar el script CLI (service role **local**, nunca en chat) documentado en `specs/KAN-293-error-monitoring/plan.md`:

```bash
cd admin-portal
npx tsx scripts/system-status.ts activate \
  --severity critical \
  --en "…" \
  --es "…"
```

O SQL editor (emergencia) insertando fila `active=true` en `cadenza_system_status` tras migración aprobada.

Verificar: abrir admin-portal y technician-app → banner visible EN/ES.

## 4. Fix o revert

Seguir el flujo de deploy existente (`docs/DEPLOYMENT-GUIDE.md` / GitHub → Vercel):

- Hotfix en branch → PR → develop/preview → production, **o**
- Revert del commit/release defectuoso.

No cambiar secrets de Stripe/Supabase salvo que el incidente lo exija (solo Gabriel).

## 5. Verificar READY

Checklist mínimo post-fix:

- [ ] Deploy Vercel **Ready**
- [ ] Login admin OK
- [ ] `GET /api/billing/plans` → 200 con planes
- [ ] `GET /api/health` → `{ ok: true }`
- [ ] Issue Sentry: confirmar que nuevos eventos cesan o bajan
- [ ] (Mobile) abrir app / EAS Update si aplica

## 6. Apagar banner

```bash
npx tsx scripts/system-status.ts deactivate
```

Confirmar desaparición en admin + app (puede tardar hasta el poll ~60s).

## 7. Post-mortem (breve)

En el issue de Sentry o nota interna (no datos de clientes):

- Qué falló / impacto aproximado (sin nombres de propiedades)
- Root cause + fix/revert SHA
- ¿Hubo gap de alerta o de scrubbing?
- Follow-ups (tests, más `logError`, subir plan Sentry solo si cuota)

## 8. Comunicaciones

| Audiencia | v1 |
|-----------|----|
| Gabriel / email Sentry | Automático |
| Office / técnicos | Banner in-app |
| Clientes finales (email/SMS) | **Solo con OK explícito de Gabriel** |

## Referencias

- SDD: `specs/KAN-293-error-monitoring/`
- OpenSpec: `openspec/changes/kan-293-error-monitoring/`
- Deploy: `docs/DEPLOYMENT-GUIDE.md`
