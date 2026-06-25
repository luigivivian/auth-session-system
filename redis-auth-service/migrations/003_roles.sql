-- Least-privilege role for the GraphQL gateway. The gateway never writes
-- Postgres (all writes go through redis-auth-service) and must never read the
-- password hash. Column-level SELECT enforces both: no write grants, and
-- password_hash is excluded.
CREATE ROLE gateway_ro WITH LOGIN PASSWORD 'gateway_ro';
GRANT CONNECT ON DATABASE auth TO gateway_ro;
GRANT USAGE ON SCHEMA public TO gateway_ro;
GRANT SELECT (id, email, name, role, permissions) ON users TO gateway_ro;

-- The write service needs full DML on users but not superuser. A compromise of
-- the write service is then bounded to the users table.
CREATE ROLE auth_rw WITH LOGIN PASSWORD 'auth_rw';
GRANT CONNECT ON DATABASE auth TO auth_rw;
GRANT USAGE ON SCHEMA public TO auth_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON users TO auth_rw;
