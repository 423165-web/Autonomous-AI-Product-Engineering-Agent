# Database layer

The PostgreSQL schema lives in \`schema.sql\`. Database connection code and migration setup run from the backend. The database is optional and is not connected until \`DATABASE_URL\` is set in \`backend/.env.local\`.
