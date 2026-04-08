-- Test admin bootstrap for local/shared QA environments.
-- This script:
-- 1) Ensures default tenant exists
-- 2) Creates/updates a default admin login
-- 3) Enforces exactly one admin in default tenant (shared tester admin)
-- 4) Ensures instance_config row exists
--
-- Default tester login after run:
--   email:    madhavkumar691996@gmail.com
--   password: Admin@12345

BEGIN;

INSERT INTO tenants (name, slug, is_active, created_at, updated_at)
VALUES ('Default University', 'default', TRUE, NOW(), NOW())
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  is_active = TRUE,
  updated_at = NOW();

WITH default_tenant AS (
  SELECT id
  FROM tenants
  WHERE slug = 'default'
  LIMIT 1
)
UPDATE users
SET
  user_type = 'student',
  updated_at = NOW()
WHERE tenant_id = (SELECT id FROM default_tenant)
  AND LOWER(COALESCE(user_type, '')) = 'admin'
  AND LOWER(COALESCE(email, '')) <> 'madhavkumar691996@gmail.com';

WITH default_tenant AS (
  SELECT id
  FROM tenants
  WHERE slug = 'default'
  LIMIT 1
)
INSERT INTO users (
  tenant_id,
  first_name,
  last_name,
  email,
  user_type,
  status,
  password_hash,
  created_at,
  updated_at
)
SELECT
  default_tenant.id,
  'Madhav',
  'Mishra',
  'madhavkumar691996@gmail.com',
  'admin',
  'active',
  '$2b$12$b/mk65aDf4qI/bN6.DfqFu7c03heZL7j0vdVwHqMkmuviEBJxNRr.',
  NOW(),
  NOW()
FROM default_tenant
ON CONFLICT (email) DO UPDATE
SET
  tenant_id = EXCLUDED.tenant_id,
  first_name = EXCLUDED.first_name,
  last_name = EXCLUDED.last_name,
  user_type = 'admin',
  status = 'active',
  password_hash = EXCLUDED.password_hash,
  updated_at = NOW();

INSERT INTO instance_config (tenant_id, name, branding, settings, created_at, updated_at)
SELECT
  t.id,
  'GrowQR Instance',
  '{}'::json,
  '{}'::json,
  NOW(),
  NOW()
FROM tenants t
WHERE t.slug = 'default'
ON CONFLICT (tenant_id) DO UPDATE
SET
  updated_at = NOW();

COMMIT;
